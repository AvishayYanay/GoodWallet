import { describe, expect, it } from "vitest"

import { type Tx, TxDirection } from "@/hooks/useLedger/types"

import {
  LOCAL_ACTIVITY_LIMIT,
  localActivityKey,
  localActivityOwner,
  mergeLocalActivity,
  parseLocalActivity,
  SHIELDED_METHOD,
  serializeLocalActivity,
} from "./localActivity"

const tx = (overrides: Partial<Tx> = {}): Tx => ({
  chainId: 42220,
  hash: "0xaaa",
  amount: "2",
  timestamp: 100,
  from: "0xme",
  to: "0xfriend",
  tokenAddress: "0xgd",
  method: "Sent (Private)",
  txDirection: TxDirection.OUTGOING,
  isPrivate: true,
  ...overrides,
})

describe("localActivity", () => {
  it("keys per chain and lower-cased account", () => {
    expect(localActivityKey(42220, "0xAbC")).toBe("activity:local:42220:0xabc")
  })

  it("owns outgoing entries by sender and incoming ones by receiver", () => {
    expect(localActivityOwner(tx())).toBe("0xme")
    expect(
      localActivityOwner(
        tx({ txDirection: TxDirection.INCOMING, from: "0xwrap", to: "0xme2" }),
      ),
    ).toBe("0xme2")
  })

  it("round-trips through serialize / parse, keeping isPrivate and method", () => {
    const entries = [tx(), tx({ hash: "0xbbb", method: SHIELDED_METHOD })]
    expect(parseLocalActivity(serializeLocalActivity(entries))).toEqual(entries)
  })

  it("only serializes known Tx fields", () => {
    const withExtra = { ...tx(), secret: "nope" } as Tx
    expect(serializeLocalActivity([withExtra])).not.toContain("secret")
  })

  it("treats missing, corrupt or invalid data as empty / drops invalid entries", () => {
    expect(parseLocalActivity(null)).toEqual([])
    expect(parseLocalActivity("{not json")).toEqual([])
    expect(parseLocalActivity('{"a":1}')).toEqual([])
    expect(
      parseLocalActivity(JSON.stringify([tx(), { hash: 1 }, null, "x"])),
    ).toEqual([tx()])
  })

  it("de-duplicates by hash case-insensitively, keeping the private flag", () => {
    const merged = mergeLocalActivity(
      [tx({ hash: "0xABC" })],
      [tx({ hash: "0xabc", isPrivate: undefined, amount: "3" })],
    )
    expect(merged).toHaveLength(1)
    expect(merged[0]).toMatchObject({ amount: "3", isPrivate: true })
  })

  it("sorts newest first and caps the list", () => {
    const many = Array.from({ length: LOCAL_ACTIVITY_LIMIT + 5 }, (_, i) =>
      tx({ hash: `0x${i}`, timestamp: i }),
    )
    const merged = mergeLocalActivity([], many)
    expect(merged).toHaveLength(LOCAL_ACTIVITY_LIMIT)
    expect(merged[0].timestamp).toBe(LOCAL_ACTIVITY_LIMIT + 4)
    expect(merged.at(-1)?.timestamp).toBe(5)

    expect(
      mergeLocalActivity([tx({ hash: "0x1", timestamp: 1 })], [tx()], 1),
    ).toEqual([tx()])
  })
})
