/**
 * Pure helpers behind the Private Send (Bubble ERC-7984) UX: readiness classification, step lists with
 * plain-English signing explanations, and mapping of raw wallet / JSON-RPC errors to human-readable messages.
 *
 * No React, store or network dependencies, so everything here is unit-testable.
 */
import type { PrivateSendStepKind } from "@/lib/soda/client"

// ---------------------------------------------------------------------------
// Readiness (1 step vs 2 steps)
// ---------------------------------------------------------------------------

/**
 * - `ready`: the private balance covers the amount, a single confidential transfer is enough.
 * - `needsShield`: public + private covers it, the shortfall is shielded first (2 steps).
 * - `insufficient`: public + private does not cover the amount.
 * - `locked`: the private balance is not decrypted yet (Bubble not unlocked), so it cannot be classified.
 */
export type PrivateReadiness =
  | "ready"
  | "needsShield"
  | "insufficient"
  | "locked"

export type PrivateBalances = {
  /** Amount to send, in token units (0 while the user has not typed one). */
  amount: bigint
  publicBalance: bigint
  /** Decrypted private balance; `null` while locked. */
  privateBalance: bigint | null
}

export const classifyPrivateReadiness = ({
  amount,
  publicBalance,
  privateBalance,
}: PrivateBalances): PrivateReadiness => {
  if (privateBalance === null) return "locked"
  if (amount <= 0n) {
    // No amount yet: describe what a send would take from what the wallet holds.
    if (privateBalance > 0n) return "ready"
    return publicBalance > 0n ? "needsShield" : "insufficient"
  }
  if (privateBalance >= amount) return "ready"
  return publicBalance + privateBalance >= amount
    ? "needsShield"
    : "insufficient"
}

/** Public tokens that must be shielded before the transfer (0 when the private balance covers it). */
export const getShieldDeficit = ({
  amount,
  privateBalance,
}: Pick<PrivateBalances, "amount" | "privateBalance">): bigint => {
  const available = privateBalance ?? 0n
  return amount > available ? amount - available : 0n
}

// ---------------------------------------------------------------------------
// Balance sources + send limit
// ---------------------------------------------------------------------------

/** Converts an amount between two decimal precisions (e.g. Bubble underlying units -> wallet token units). */
export const rescaleUnits = (
  value: bigint,
  fromDecimals: number,
  toDecimals: number,
): bigint => {
  const diff = toDecimals - fromDecimals
  if (diff === 0) return value
  return diff > 0 ? value * 10n ** BigInt(diff) : value / 10n ** BigInt(-diff)
}

export type PublicBalanceSources = {
  /** GoodWallet's own live ERC-20 balance (what the Home screen shows), in token units. */
  walletBalance: bigint | undefined
  /**
   * Whether `walletBalance` comes from GoodWallet's balance list. `false` when the token is missing from the list
   * and the Send form synthesised a zero for it (a Bubble token held only privately).
   */
  walletBalanceIsLive: boolean
  /** Public balance read by the Bubble hook; `undefined` while it is loading or failed. */
  bubbleBalance: bigint | undefined
}

/**
 * The public balance the Send form trusts. GoodWallet's live token balance is the source of truth; the Bubble
 * hook's own read can be stale (refreshed once a minute, kept across revalidations) or still loading, so it only
 * fills in when GoodWallet does not list the token at all.
 */
export const resolvePublicBalance = ({
  walletBalance,
  walletBalanceIsLive,
  bubbleBalance,
}: PublicBalanceSources): bigint | undefined => {
  if (walletBalanceIsLive && walletBalance !== undefined) return walletBalance
  return bubbleBalance ?? walletBalance
}

export type SendLimitInput = {
  /** Public balance of the token being sent, in token units. */
  publicBalance: bigint
  /** Decrypted private balance; `null` while locked (counts as 0). */
  privateBalance: bigint | null
  /** "Send privately" is on: inline auto-shield lets public + private be spent. */
  isPrivate: boolean
  /** The token being sent is the chain's native (gas) token. */
  isNativeToken: boolean
  /** Network fee of the send, in native units. */
  networkFee: bigint
  /** Native (gas) balance, in native units. */
  nativeBalance: bigint
}

export type SendLimit = {
  /** Most the user can send, in token units. */
  maxUnits: bigint
  /**
   * The native balance cannot pay the fee. This is reported on its own (low-gas banner) and never folded into
   * `maxUnits` for a non-native token: "0 G$ available" for a wallet holding 10 G$ but no CELO is wrong.
   */
  isGasInsufficient: boolean
}

export const computeSendLimit = ({
  publicBalance,
  privateBalance,
  isPrivate,
  isNativeToken,
  networkFee,
  nativeBalance,
}: SendLimitInput): SendLimit => {
  const isGasInsufficient = nativeBalance < networkFee
  if (isPrivate) {
    return {
      maxUnits: publicBalance + (privateBalance ?? 0n),
      isGasInsufficient,
    }
  }
  if (!isNativeToken) return { maxUnits: publicBalance, isGasInsufficient }
  // Native token: the fee comes out of the same balance.
  const afterFee = publicBalance - networkFee
  return {
    maxUnits: isGasInsufficient || afterFee < 0n ? 0n : afterFee,
    isGasInsufficient,
  }
}

/** Whether `amount` is more than the user can send (0 / no amount never exceeds). */
export const exceedsSendLimit = (amount: bigint, maxUnits: bigint): boolean =>
  amount > 0n && amount > maxUnits

// ---------------------------------------------------------------------------
// Step list + plain-English signing explanations
// ---------------------------------------------------------------------------

/** The copy each step needs; the app passes `translations.bubble.privateSend`. */
export type PrivateSendStepCopy = {
  approveTitle: string
  approveDescription: (symbol: string) => string
  approveSigning: (symbol: string) => string
  shieldTitle: (amount: string) => string
  shieldDescription: string
  shieldSigning: (amount: string) => string
  transferTitle: string
  transferDescription: (amount: string, recipient: string) => string
  transferSigning: (amount: string, recipient: string) => string
}

export type PrivateSendStepView = {
  kind: PrivateSendStepKind
  /** Short label, e.g. "Confidential transfer". */
  title: string
  /** One-line summary for the review preview. */
  description: string
  /** What the user is signing, shown while the step is active. */
  signing: string
}

export type PrivateSendStepInput = {
  /** Token symbol, e.g. "G$". */
  symbol: string
  /** Formatted amount being sent, including the symbol (e.g. "100 G$"). */
  amountText: string
  /** Formatted amount being shielded first, including the symbol; defaults to `amountText`. */
  shieldAmountText?: string
  /** Display form of the recipient (ENS or shortened address). */
  recipientText: string
  needsShield: boolean
  /** Only meaningful with `needsShield`: the token allowance does not cover the shield yet. */
  needsApproval: boolean
}

/** Canonical execution order of private-send steps. */
export const PRIVATE_SEND_STEP_ORDER: readonly PrivateSendStepKind[] = [
  "approve",
  "wrap",
  "confidentialTransfer",
]

/** The step kinds a send runs, in order. */
export const getPrivateSendStepKinds = ({
  needsShield,
  needsApproval,
}: Pick<
  PrivateSendStepInput,
  "needsShield" | "needsApproval"
>): PrivateSendStepKind[] => {
  if (!needsShield) return ["confidentialTransfer"]
  return needsApproval
    ? ["approve", "wrap", "confidentialTransfer"]
    : ["wrap", "confidentialTransfer"]
}

export const describePrivateSendStep = (
  kind: PrivateSendStepKind,
  input: Omit<PrivateSendStepInput, "needsShield" | "needsApproval">,
  copy: PrivateSendStepCopy,
): PrivateSendStepView => {
  switch (kind) {
    case "approve":
      return {
        kind,
        title: copy.approveTitle,
        description: copy.approveDescription(input.symbol),
        signing: copy.approveSigning(input.symbol),
      }
    case "wrap": {
      const shieldAmount = input.shieldAmountText ?? input.amountText
      return {
        kind,
        title: copy.shieldTitle(shieldAmount),
        description: copy.shieldDescription,
        signing: copy.shieldSigning(shieldAmount),
      }
    }
    case "confidentialTransfer":
      return {
        kind,
        title: copy.transferTitle,
        description: copy.transferDescription(
          input.amountText,
          input.recipientText,
        ),
        signing: copy.transferSigning(input.amountText, input.recipientText),
      }
  }
}

export const buildPrivateSendSteps = (
  input: PrivateSendStepInput,
  copy: PrivateSendStepCopy,
): PrivateSendStepView[] =>
  getPrivateSendStepKinds(input).map((kind) =>
    describePrivateSendStep(kind, input, copy),
  )

/** Merges planned step kinds with kinds seen at runtime (e.g. an approval the plan did not expect), in order. */
export const mergeStepKinds = (
  planned: readonly PrivateSendStepKind[],
  seen: readonly PrivateSendStepKind[],
): PrivateSendStepKind[] =>
  PRIVATE_SEND_STEP_ORDER.filter(
    (kind) => planned.includes(kind) || seen.includes(kind),
  )

// ---------------------------------------------------------------------------
// Friendly errors (never show raw JSON-RPC payloads)
// ---------------------------------------------------------------------------

export type TxErrorKind =
  | "insufficientGas"
  | "rejected"
  | "network"
  | "pendingTx"
  | "reverted"
  | "confirmationTimeout"
  | "unknown"

export type TxErrorMessages = {
  insufficientGas: (nativeSymbol: string) => string
  rejected: string
  network: string
  pendingTx: string
  reverted: string
  /** The transaction was broadcast but not confirmed in time (falls back to `network`). */
  confirmationTimeout?: string
  unknown: string
}

const MAX_ERROR_DEPTH = 4

/** Every message-like string and error code found on an error, its `info` / `error` / `cause` chain included. */
const collectErrorText = (error: unknown, depth = 0): string[] => {
  if (error == null || depth > MAX_ERROR_DEPTH) return []
  if (typeof error === "string") return [error]
  if (typeof error === "number") return [String(error)]
  if (typeof error !== "object") return []

  const record = error as Record<string, unknown>
  const texts: string[] = []
  for (const key of ["code", "name", "shortMessage", "message", "details"]) {
    const value = record[key]
    if (typeof value === "string" || typeof value === "number") {
      texts.push(String(value))
    }
  }
  for (const key of ["info", "error", "cause", "data"]) {
    texts.push(...collectErrorText(record[key], depth + 1))
  }
  return texts
}

const INSUFFICIENT_GAS_PATTERNS = [
  /insufficient funds for (gas|intrinsic transaction cost|transfer)/i,
  /\bINSUFFICIENT_FUNDS\b/,
  /InsufficientFundsError/,
  /gas \* price \+ value/i,
  /sender doesn't have enough funds/i,
]
const REJECTED_PATTERNS = [
  /\bACTION_REJECTED\b/,
  /^4001$/,
  /user (rejected|denied|cancel+ed)/i,
  /rejected by (the )?user/i,
]
const PENDING_TX_PATTERNS = [
  /nonce (too low|has already been used)/i,
  /\bNONCE_EXPIRED\b/,
  /replacement (transaction )?underpriced/i,
  /\bREPLACEMENT_UNDERPRICED\b/,
  /already known/i,
]
const NETWORK_PATTERNS = [
  /\b(NETWORK_ERROR|TIMEOUT|SERVER_ERROR)\b/,
  /failed to fetch/i,
  /network (error|request failed)/i,
  /timed? ?out/i,
  /ECONN(RESET|REFUSED)/,
  /HTTP request failed/i,
]
const CONFIRMATION_TIMEOUT_PATTERNS = [
  /WaitForTransactionReceiptTimeoutError/,
  /timed out while waiting for transaction/i,
]
const REVERTED_PATTERNS = [
  /\bCALL_EXCEPTION\b/,
  /execution reverted/i,
  /transaction failed on chain/i,
]

const matchesAny = (texts: string[], patterns: RegExp[]) =>
  texts.some((text) => patterns.some((pattern) => pattern.test(text)))

/** Classifies an ethers / viem / JSON-RPC / Bubble error. Order matters: gas before generic RPC failures. */
export const classifyTxError = (error: unknown): TxErrorKind => {
  const texts = collectErrorText(error)
  if (matchesAny(texts, INSUFFICIENT_GAS_PATTERNS)) return "insufficientGas"
  if (matchesAny(texts, REJECTED_PATTERNS)) return "rejected"
  if (matchesAny(texts, PENDING_TX_PATTERNS)) return "pendingTx"
  if (matchesAny(texts, REVERTED_PATTERNS)) return "reverted"
  if (matchesAny(texts, CONFIRMATION_TIMEOUT_PATTERNS)) {
    return "confirmationTimeout"
  }
  if (matchesAny(texts, NETWORK_PATTERNS)) return "network"
  return "unknown"
}

const MAX_READABLE_LENGTH = 160

/**
 * Whether a message is safe to show as is: short, a sentence, and free of JSON, ethers' `key=value` dumps,
 * request ids and long hex payloads.
 */
export const isHumanReadableMessage = (message: string): boolean => {
  const trimmed = message.trim()
  if (!trimmed || trimmed.length > MAX_READABLE_LENGTH) return false
  if (/[{}[\]]/.test(trimmed)) return false
  if (/\b(code|version|info|transaction|data)=/i.test(trimmed)) return false
  if (/0x[0-9a-f]{40,}/i.test(trimmed)) return false
  if (/jsonrpc|-320\d\d/i.test(trimmed)) return false
  return true
}

const getOwnMessage = (error: unknown): string | undefined => {
  if (typeof error === "string") return error
  if (error instanceof Error) return error.message
  if (error && typeof error === "object") {
    const message = (error as Record<string, unknown>).message
    if (typeof message === "string") return message
  }
  return undefined
}

/**
 * Human-readable message for any send / shield / unshield error. Known failures map to friendly copy; an unknown
 * error keeps its own message only when it is already human-readable (e.g. Bubble's "Unlock your private balance
 * first."), otherwise falls back to a generic message. Raw JSON-RPC payloads are never returned.
 */
export const toFriendlyTxError = (
  error: unknown,
  messages: TxErrorMessages,
  nativeSymbol: string,
): { kind: TxErrorKind; message: string } => {
  const kind = classifyTxError(error)
  switch (kind) {
    case "insufficientGas":
      return { kind, message: messages.insufficientGas(nativeSymbol) }
    case "confirmationTimeout":
      return {
        kind,
        message: messages.confirmationTimeout ?? messages.network,
      }
    case "unknown": {
      const own = getOwnMessage(error)
      return {
        kind,
        message:
          own && isHumanReadableMessage(own) ? own.trim() : messages.unknown,
      }
    }
    default:
      return { kind, message: messages[kind] }
  }
}
