import { describe, expect, it } from "vitest"

import en from "@/translations/translations/en"

import {
  buildPrivateSendSteps,
  classifyPrivateReadiness,
  classifyTxError,
  computeSendLimit,
  exceedsSendLimit,
  getPrivateSendStepKinds,
  getShieldDeficit,
  isHumanReadableMessage,
  mergeStepKinds,
  rescaleUnits,
  resolvePublicBalance,
  toFriendlyTxError,
} from "./privateSendUx"

const copy = en.bubble.privateSend
const txErrors = en.send.txErrors
const G = 10n ** 18n

/** What ethers v6 throws when the RPC rejects a broadcast for lack of gas funds. */
const ETHERS_INSUFFICIENT_FUNDS_MESSAGE =
  'insufficient funds for intrinsic transaction cost (transaction="0x02f8b182a4ec80843b9aca00850ba43b74008316e36094' +
  '9b58a8555f347e1815ad1baebf7f7b45a27d9bc680b844", info={ "error": { "code": -32000, "message": ' +
  '"insufficient funds for gas * price + value: balance 1000, tx cost 3900000000000000, overshot 3899999999999000" } }, ' +
  "code=INSUFFICIENT_FUNDS, version=6.13.4)"

const makeEthersInsufficientFundsError = () =>
  Object.assign(new Error(ETHERS_INSUFFICIENT_FUNDS_MESSAGE), {
    code: "INSUFFICIENT_FUNDS",
    shortMessage: "insufficient funds for intrinsic transaction cost",
    info: {
      error: {
        code: -32000,
        message:
          "insufficient funds for gas * price + value: balance 1000, tx cost 3900000000000000, overshot 3899999999999000",
      },
    },
  })

describe("classifyPrivateReadiness", () => {
  it("is 1 step when the private balance covers the amount", () => {
    expect(
      classifyPrivateReadiness({
        amount: 10n * G,
        publicBalance: 0n,
        privateBalance: 10n * G,
      }),
    ).toBe("ready")
    expect(
      classifyPrivateReadiness({
        amount: 5n * G,
        publicBalance: 100n * G,
        privateBalance: 20n * G,
      }),
    ).toBe("ready")
  })

  it("is 2 steps when public + private covers the amount but private alone does not", () => {
    expect(
      classifyPrivateReadiness({
        amount: 30n * G,
        publicBalance: 25n * G,
        privateBalance: 10n * G,
      }),
    ).toBe("needsShield")
    expect(
      classifyPrivateReadiness({
        amount: 30n * G,
        publicBalance: 30n * G,
        privateBalance: 0n,
      }),
    ).toBe("needsShield")
  })

  it("is insufficient when public + private does not cover the amount", () => {
    expect(
      classifyPrivateReadiness({
        amount: 50n * G,
        publicBalance: 25n * G,
        privateBalance: 10n * G,
      }),
    ).toBe("insufficient")
  })

  it("describes what a send would take while no amount is entered", () => {
    expect(
      classifyPrivateReadiness({
        amount: 0n,
        publicBalance: 0n,
        privateBalance: 1n,
      }),
    ).toBe("ready")
    expect(
      classifyPrivateReadiness({
        amount: 0n,
        publicBalance: 5n * G,
        privateBalance: 0n,
      }),
    ).toBe("needsShield")
    expect(
      classifyPrivateReadiness({
        amount: 0n,
        publicBalance: 0n,
        privateBalance: 0n,
      }),
    ).toBe("insufficient")
  })

  it("is locked while the private balance is not decrypted", () => {
    expect(
      classifyPrivateReadiness({
        amount: 1n,
        publicBalance: 100n,
        privateBalance: null,
      }),
    ).toBe("locked")
  })
})

describe("getShieldDeficit", () => {
  it("is the shortfall of the private balance", () => {
    expect(getShieldDeficit({ amount: 30n, privateBalance: 10n })).toBe(20n)
    expect(getShieldDeficit({ amount: 30n, privateBalance: null })).toBe(30n)
    expect(getShieldDeficit({ amount: 30n, privateBalance: 40n })).toBe(0n)
  })
})

describe("resolvePublicBalance", () => {
  it("prefers GoodWallet's live token balance over a stale Bubble 0n", () => {
    expect(
      resolvePublicBalance({
        walletBalance: 10n * G,
        walletBalanceIsLive: true,
        bubbleBalance: 0n,
      }),
    ).toBe(10n * G)
  })

  it("uses GoodWallet's balance while the Bubble hook is still loading", () => {
    expect(
      resolvePublicBalance({
        walletBalance: 10n * G,
        walletBalanceIsLive: true,
        bubbleBalance: undefined,
      }),
    ).toBe(10n * G)
  })

  it("falls back to Bubble only when GoodWallet does not list the token", () => {
    expect(
      resolvePublicBalance({
        walletBalance: 0n,
        walletBalanceIsLive: false,
        bubbleBalance: 3n * G,
      }),
    ).toBe(3n * G)
    expect(
      resolvePublicBalance({
        walletBalance: 0n,
        walletBalanceIsLive: false,
        bubbleBalance: undefined,
      }),
    ).toBe(0n)
    expect(
      resolvePublicBalance({
        walletBalance: undefined,
        walletBalanceIsLive: false,
        bubbleBalance: undefined,
      }),
    ).toBeUndefined()
  })
})

describe("rescaleUnits", () => {
  it("converts between decimal precisions", () => {
    expect(rescaleUnits(10n * G, 18, 18)).toBe(10n * G)
    expect(rescaleUnits(10n * 10n ** 6n, 6, 18)).toBe(10n * G)
    expect(rescaleUnits(10n * G, 18, 2)).toBe(1000n)
  })
})

describe("computeSendLimit", () => {
  const CELO = 10n ** 18n
  const gasPrice = 25n * 10n ** 9n
  const privateFee = gasPrice * 1_500_000n

  it("10 G$ public, 0 private, no CELO: 10 G$ is still available and 10 does not exceed it", () => {
    const limit = computeSendLimit({
      publicBalance: 10n * G,
      privateBalance: 0n,
      isPrivate: true,
      isNativeToken: false,
      networkFee: privateFee,
      nativeBalance: 0n,
    })
    expect(limit.maxUnits).toBe(10n * G)
    // Gas is reported separately (low-gas banner), not as "exceeds your balance".
    expect(limit.isGasInsufficient).toBe(true)
    expect(exceedsSendLimit(10n * G, limit.maxUnits)).toBe(false)
    expect(exceedsSendLimit(10n * G + 1n, limit.maxUnits)).toBe(true)
  })

  it("10 G$ public with CELO for gas, private locked", () => {
    const limit = computeSendLimit({
      publicBalance: 10n * G,
      privateBalance: null,
      isPrivate: true,
      isNativeToken: false,
      networkFee: privateFee,
      nativeBalance: CELO,
    })
    expect(limit).toEqual({ maxUnits: 10n * G, isGasInsufficient: false })
    expect(exceedsSendLimit(10n * G, limit.maxUnits)).toBe(false)
  })

  it("adds the private balance for a private send", () => {
    expect(
      computeSendLimit({
        publicBalance: 10n * G,
        privateBalance: 5n * G,
        isPrivate: true,
        isNativeToken: false,
        networkFee: 1n,
        nativeBalance: CELO,
      }).maxUnits,
    ).toBe(15n * G)
  })

  it("is the public balance for a public ERC-20 send, even without gas", () => {
    expect(
      computeSendLimit({
        publicBalance: 10n * G,
        privateBalance: 5n * G,
        isPrivate: false,
        isNativeToken: false,
        networkFee: privateFee,
        nativeBalance: 0n,
      }),
    ).toEqual({ maxUnits: 10n * G, isGasInsufficient: true })
  })

  it("subtracts the fee from a native-token send and floors at zero", () => {
    expect(
      computeSendLimit({
        publicBalance: CELO,
        privateBalance: null,
        isPrivate: false,
        isNativeToken: true,
        networkFee: 1000n,
        nativeBalance: CELO,
      }).maxUnits,
    ).toBe(CELO - 1000n)
    expect(
      computeSendLimit({
        publicBalance: 500n,
        privateBalance: null,
        isPrivate: false,
        isNativeToken: true,
        networkFee: 1000n,
        nativeBalance: 500n,
      }),
    ).toEqual({ maxUnits: 0n, isGasInsufficient: true })
  })
})

describe("10 G$ public / 0 private end to end (CEO report)", () => {
  // What usePrivateSendState + useAmountLimits do: resolve the public balance, then the limit, then validate.
  const run = (bubbleBalance: bigint | undefined, nativeBalance: bigint) => {
    const publicBalance = resolvePublicBalance({
      walletBalance: 10n * G,
      walletBalanceIsLive: true,
      bubbleBalance,
    })
    if (publicBalance === undefined) throw new Error("no public balance")
    const limit = computeSendLimit({
      publicBalance,
      privateBalance: 0n,
      isPrivate: true,
      isNativeToken: false,
      networkFee: 25n * 10n ** 9n * 1_500_000n,
      nativeBalance,
    })
    return { publicBalance, limit }
  }

  for (const [label, bubbleBalance] of [
    ["Bubble hook returns 0n", 0n],
    ["Bubble hook still loading", undefined],
    ["Bubble hook agrees", 10n * G],
  ] as const) {
    for (const nativeBalance of [0n, 10n ** 18n]) {
      it(`${label}, ${nativeBalance === 0n ? "no" : "some"} CELO`, () => {
        const { publicBalance, limit } = run(bubbleBalance, nativeBalance)
        expect(publicBalance).toBe(10n * G)
        expect(limit.maxUnits).toBe(10n * G)
        expect(exceedsSendLimit(10n * G, limit.maxUnits)).toBe(false)
        // Private 0 -> the send shields first: 2 steps, not "insufficient".
        expect(
          classifyPrivateReadiness({
            amount: 10n * G,
            publicBalance,
            privateBalance: 0n,
          }),
        ).toBe("needsShield")
      })
    }
  }
})

describe("private send steps", () => {
  const base = {
    symbol: "G$",
    amountText: "100 G$",
    recipientText: "0x1234...abcd",
  }

  it("is a single confidential transfer when the private balance covers it", () => {
    const steps = buildPrivateSendSteps(
      { ...base, needsShield: false, needsApproval: false },
      copy,
    )
    expect(steps.map((step) => step.kind)).toEqual(["confidentialTransfer"])
    expect(steps[0]).toEqual({
      kind: "confidentialTransfer",
      title: "Confidential transfer",
      description: "Send 100 G$ privately to 0x1234...abcd",
      signing:
        "Approve sending 100 G$ privately to 0x1234...abcd. Transfer details stay hidden on-chain.",
    })
  })

  it("ignores needsApproval when nothing is shielded", () => {
    expect(
      getPrivateSendStepKinds({ needsShield: false, needsApproval: true }),
    ).toEqual(["confidentialTransfer"])
  })

  it("shields first, then transfers, when the private balance is short", () => {
    const steps = buildPrivateSendSteps(
      {
        ...base,
        shieldAmountText: "60 G$",
        needsShield: true,
        needsApproval: false,
      },
      copy,
    )
    expect(steps.map((step) => step.kind)).toEqual([
      "wrap",
      "confidentialTransfer",
    ])
    expect(steps[0]).toEqual({
      kind: "wrap",
      title: "Shield 60 G$",
      description: "Move to your private balance",
      signing:
        "Shield 60 G$ into your private balance — funds stay in your wallet",
    })
    expect(steps[1].description).toBe("Send 100 G$ privately to 0x1234...abcd")
  })

  it("shields the full amount when no shield amount is given", () => {
    const [shield] = buildPrivateSendSteps(
      { ...base, needsShield: true, needsApproval: false },
      copy,
    )
    expect(shield.title).toBe("Shield 100 G$")
  })

  it("adds a one-time approval before shielding when the allowance is missing", () => {
    const steps = buildPrivateSendSteps(
      { ...base, needsShield: true, needsApproval: true },
      copy,
    )
    expect(steps.map((step) => step.kind)).toEqual([
      "approve",
      "wrap",
      "confidentialTransfer",
    ])
    expect(steps[0]).toEqual({
      kind: "approve",
      title: "One-time approval",
      description: "Allow shielding G$",
      signing: "One-time token approval to allow shielding G$",
    })
  })

  it("merges runtime steps into the planned order", () => {
    expect(
      mergeStepKinds(["wrap", "confidentialTransfer"], ["approve", "wrap"]),
    ).toEqual(["approve", "wrap", "confidentialTransfer"])
    expect(mergeStepKinds(["confidentialTransfer"], [])).toEqual([
      "confidentialTransfer",
    ])
  })
})

describe("classifyTxError", () => {
  it("detects ethers INSUFFICIENT_FUNDS errors", () => {
    expect(classifyTxError(makeEthersInsufficientFundsError())).toBe(
      "insufficientGas",
    )
  })

  it("detects the raw JSON-RPC 'insufficient funds for gas * price + value' message", () => {
    expect(
      classifyTxError(
        new Error(
          '{"jsonrpc":"2.0","id":7,"error":{"code":-32000,"message":"insufficient funds for gas * price + value: balance 0, tx cost 26000000000000000, overshot 26000000000000000"}}',
        ),
      ),
    ).toBe("insufficientGas")
    expect(
      classifyTxError({
        code: -32000,
        message: "insufficient funds for gas * price + value",
      }),
    ).toBe("insufficientGas")
    expect(classifyTxError("insufficient funds for gas * price + value")).toBe(
      "insufficientGas",
    )
  })

  it("detects viem's InsufficientFundsError through the cause chain", () => {
    const viemError = Object.assign(new Error("Execution failed"), {
      name: "TransactionExecutionError",
      cause: Object.assign(new Error("The total cost exceeds the balance"), {
        name: "InsufficientFundsError",
      }),
    })
    expect(classifyTxError(viemError)).toBe("insufficientGas")
  })

  it("classifies rejections, pending nonces, reverts and network failures", () => {
    expect(
      classifyTxError(
        Object.assign(new Error("user rejected action"), {
          code: "ACTION_REJECTED",
        }),
      ),
    ).toBe("rejected")
    expect(classifyTxError({ code: 4001, message: "denied" })).toBe("rejected")
    expect(classifyTxError(new Error("nonce too low: next nonce 12"))).toBe(
      "pendingTx",
    )
    expect(
      classifyTxError(
        new Error(
          "The transaction failed on chain (0x3f5a9c2b7d1e4f6a8b0c2d4e6f8a0b2c4d6e8f0a2b4c6d8e0f2a4b6c8d0e2f4a).",
        ),
      ),
    ).toBe("reverted")
    expect(classifyTxError(new TypeError("Failed to fetch"))).toBe("network")
  })

  it("is unknown for anything else", () => {
    expect(
      classifyTxError(new Error("Unlock your private balance first.")),
    ).toBe("unknown")
    expect(classifyTxError(undefined)).toBe("unknown")
  })
})

describe("toFriendlyTxError", () => {
  it("maps insufficient gas to a plain-English message with the native symbol", () => {
    const result = toFriendlyTxError(
      makeEthersInsufficientFundsError(),
      txErrors,
      "CELO",
    )
    expect(result).toEqual({
      kind: "insufficientGas",
      message:
        "Not enough CELO for the network fee. Add a little CELO and try again.",
    })
  })

  it("never returns raw JSON-RPC payloads", () => {
    const raw = new Error(
      'could not coalesce error (error={ "code": -32603, "message": "Internal JSON-RPC error." }, payload={ "id": 9, "jsonrpc": "2.0", "method": "eth_sendRawTransaction" }, code=UNKNOWN_ERROR, version=6.13.4)',
    )
    const result = toFriendlyTxError(raw, txErrors, "CELO")
    expect(result.kind).toBe("unknown")
    expect(result.message).toBe(txErrors.unknown)
    for (const error of [raw, makeEthersInsufficientFundsError()]) {
      const { message } = toFriendlyTxError(error, txErrors, "CELO")
      expect(message).not.toMatch(/[{}]|jsonrpc|-320\d\d|code=/i)
    }
  })

  it("keeps short human-readable messages (e.g. from the Bubble client)", () => {
    expect(
      toFriendlyTxError(
        new Error(
          "Nothing was sent: your private balance does not cover this amount.",
        ),
        txErrors,
        "CELO",
      ),
    ).toEqual({
      kind: "unknown",
      message:
        "Nothing was sent: your private balance does not cover this amount.",
    })
  })

  it("uses the translated copy for known kinds", () => {
    expect(
      toFriendlyTxError(
        { code: "ACTION_REJECTED", message: "user rejected action" },
        txErrors,
        "CELO",
      ).message,
    ).toBe(txErrors.rejected)
  })

  it("explains a receipt timeout as a still-pending transaction, not a dead network", () => {
    // What viem's waitForTransactionReceipt throws after its timeout.
    const timeout = Object.assign(
      new Error(
        `Timed out while waiting for transaction with hash "0x${"ab".repeat(32)}" to be confirmed.`,
      ),
      { name: "WaitForTransactionReceiptTimeoutError" },
    )
    expect(classifyTxError(timeout)).toBe("confirmationTimeout")
    expect(toFriendlyTxError(timeout, txErrors, "CELO")).toEqual({
      kind: "confirmationTimeout",
      message: txErrors.confirmationTimeout,
    })
  })

  it("falls back to the network message when no timeout copy is given", () => {
    const { confirmationTimeout: _, ...withoutTimeout } = txErrors
    expect(
      toFriendlyTxError(
        new Error("Timed out while waiting for transaction to be confirmed."),
        withoutTimeout,
        "CELO",
      ).message,
    ).toBe(txErrors.network)
  })

  it("still treats generic timeouts as network errors", () => {
    expect(classifyTxError(new Error("request timed out"))).toBe("network")
  })
})

describe("isHumanReadableMessage", () => {
  it("accepts plain sentences", () => {
    expect(isHumanReadableMessage("Enter a valid recipient address.")).toBe(
      true,
    )
  })

  it("rejects JSON, ethers dumps, long hex and empty text", () => {
    expect(isHumanReadableMessage('{"code":-32000}')).toBe(false)
    expect(
      isHumanReadableMessage("missing revert data (code=CALL_EXCEPTION)"),
    ).toBe(false)
    expect(isHumanReadableMessage(`bad input 0x${"ab".repeat(32)}`)).toBe(false)
    expect(isHumanReadableMessage("   ")).toBe(false)
    expect(isHumanReadableMessage("x".repeat(161))).toBe(false)
  })
})
