import {
  CELO_CHAIN_ID,
  ETHEREUM_CHAIN_ID,
  FUSE_CHAIN_ID,
  XDC_CHAIN_ID,
} from "@/chain/chain-ids"
import { CELO_ADDRESS, ZERO_ADDRESS } from "@/ethers-utils/constants"

/**
 * G$ (GoodDollar) token contracts, production and dev. Their remote logo is a hotlinked third-party image that can
 * fail to load (TokenLogo then showed a "?" placeholder), so TokenLogo renders the local G$ icon for them instead.
 */
const GOODDOLLAR_TOKEN_LIST: readonly (readonly [number, string])[] = [
  [CELO_CHAIN_ID, "0x62B8B11039FcfE5aB0C56E502b1C372A3d2a9c7A"],
  [CELO_CHAIN_ID, "0xFa51eFDc0910CCdA91732e6806912Fa12e2FD475"],
  [FUSE_CHAIN_ID, "0x495d133B938596C9984d462F007B676bDc57eCEC"],
  [FUSE_CHAIN_ID, "0x79BeecC4b165Ccf547662cB4f7C0e83b3796E5b3"],
  [ETHEREUM_CHAIN_ID, "0x67C5870b4A41D4Ebef24d2456547A03F1f3e094B"],
  [XDC_CHAIN_ID, "0xEC2136843a983885AebF2feB3931F73A8eBEe50c"],
  [XDC_CHAIN_ID, "0xA13625A72Aef90645CfCe34e25c114629d7855e7"],
]

/**
 * CELO on Celo: the native asset (GoodWallet lists it at the zero address) and its ERC-20 interface (GoldToken).
 * Its remote logo (celoscan) is hotlink-protected and showed the "?" placeholder on Portfolio and Send.
 */
const CELO_TOKEN_LIST: readonly (readonly [number, string])[] = [
  [CELO_CHAIN_ID, ZERO_ADDRESS],
  [CELO_CHAIN_ID, CELO_ADDRESS],
]

const toKeys = (list: readonly (readonly [number, string])[]) =>
  new Set(
    list.map(([chainId, address]) => `${chainId}:${address.toLowerCase()}`),
  )

const GOODDOLLAR_TOKENS: ReadonlySet<string> = toKeys(GOODDOLLAR_TOKEN_LIST)
const CELO_TOKENS: ReadonlySet<string> = toKeys(CELO_TOKEN_LIST)

const keyOf = (chainId: number, address: string) =>
  `${chainId}:${address.toLowerCase()}`

export const isGoodDollarToken = (chainId: number, address: string): boolean =>
  GOODDOLLAR_TOKENS.has(keyOf(chainId, address))

export const isCeloToken = (chainId: number, address: string): boolean =>
  CELO_TOKENS.has(keyOf(chainId, address))

/** Tokens TokenLogo draws locally instead of loading a remote image. */
export type BuiltInTokenLogo = "gooddollar" | "celo"

export const getBuiltInTokenLogo = (
  chainId: number,
  address: string,
): BuiltInTokenLogo | undefined => {
  if (isGoodDollarToken(chainId, address)) return "gooddollar"
  if (isCeloToken(chainId, address)) return "celo"
  return undefined
}

/** Up to 3 characters for a monogram placeholder ("USD₮" -> "USD", "cWETH" -> "CWE"); "?" when there is nothing. */
export const getTokenMonogram = (label: string | undefined): string => {
  const letters = Array.from((label ?? "").replace(/[^\p{L}\p{N}]/gu, ""))
  return letters.length ? letters.slice(0, 3).join("").toUpperCase() : "?"
}
