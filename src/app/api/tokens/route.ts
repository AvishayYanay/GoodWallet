// /api/tokens

import { NextResponse } from "next/server"
import type { TokensResponse } from "@lifi/sdk"
import { getAddress } from "viem"

import { AnalyticsEventTypes } from "@/analytics/types"
import { AVAILABLE_CHAINS } from "@/chain/chains"
import { getChainProvider } from "@/chain/provider/provider"
import { EVM_FAMILY } from "@/chain/types"

import { capture } from "../tracking/amplitude"
import { dbContext } from "./dbContext"
import { FALLBACK_TOKENS } from "./fallbackTokens"
import { getTokensFromLiFi } from "./lifiUtils"
import {
  addFallbackTokens,
  mutateApplyBlacklist,
  mutateApplyBlacklistForMarketCap,
  mutateApplyReservePrices,
  mutateRemoveInactiveGoodDollarPrices,
  mutateRemoveInactiveGoodDollarPricesFromLifi,
  mutateRemoveUnavailableChains,
} from "./tokenUtils"
import type {
  SelectTokens,
  StorageContext,
  TokensClientResponse,
  UpsertTokens,
} from "./types"

export const dynamic = "force-static"
export const revalidate = 3600 // 1 hour

const headers = {
  headers: {
    "Cache-Control": `public, max-age=${revalidate}`,
  },
}

export async function GET() {
  // In-memory copy of what we fetched from LI.FI (+ fallbacks), used when the DB is unavailable.
  let freshTokens: UpsertTokens | undefined
  try {
    freshTokens = await fetchTokens()
    await dbContext.upsert(freshTokens)
  } catch (e) {
    console.log("Could not update tokens", e)
  }

  let tokens: SelectTokens
  try {
    tokens = await getTokens(dbContext)
    if (Object.keys(tokens).length === 0) {
      throw new Error("Token DB is empty")
    }
  } catch (e) {
    // No Postgres (e.g. a standalone Vercel preview): serve LI.FI data if we got it, else FALLBACK_TOKENS.
    console.warn("Token DB unavailable, serving fallback tokens", e)
    tokens = applyTokenFilters(
      freshTokens ? fromUpsert(freshTokens) : getFallbackSelectTokens(),
    )
  }

  //We remove as much as possible, to reduce payload size
  const tokensResponse: TokensClientResponse = {}
  for (const chainId in tokens) {
    tokensResponse[chainId] = tokens[chainId].map(
      ({ chainId, updatedAt, logoURI, ...rest }) => rest,
    )
  }

  try {
    const amountOfTokens = Object.values(tokensResponse).reduce(
      (total, tokensPerChain) => (total += tokensPerChain.length),
      0,
    )
    capture({
      type: AnalyticsEventTypes.TokensSavedPerChain,
      amountOfTokens,
    })
  } catch (e) {
    console.warn("Could not capture token analytics", e)
  }

  return NextResponse.json({ tokens: tokensResponse }, headers)
}

const getTokens = async (context: Pick<StorageContext, "getAll">) =>
  applyTokenFilters(await context.getAll())

const applyTokenFilters = (tokens: SelectTokens) => {
  mutateApplyBlacklist(tokens)
  mutateRemoveInactiveGoodDollarPrices(tokens)
  mutateRemoveUnavailableChains(tokens)
  mutateApplyBlacklistForMarketCap(tokens)

  // Sort by market cap descendingly
  for (const chainId in tokens) {
    tokens[chainId].sort(
      (a, b) => (b.marketCapUSD ?? 0) - (a.marketCapUSD ?? 0),
    )
  }
  return tokens
}

const fetchTokens = async (): Promise<UpsertTokens> => {
  const tokensResponseFromLifi = await getTokensFromLiFi()
  await addFallbackTokens(tokensResponseFromLifi)
  mutateRemoveInactiveGoodDollarPricesFromLifi(tokensResponseFromLifi)
  await mutateApplyReservePrices(tokensResponseFromLifi)
  return convertFromLiFiToUpsert(tokensResponseFromLifi)
}

const fromUpsert = (tokens: UpsertTokens): SelectTokens => {
  const res: SelectTokens = {}
  for (const [chainId, tokensInChain] of Object.entries(tokens)) {
    res[chainId] = tokensInChain.map((token) => ({
      chainId: Number(chainId),
      address: token.address,
      logoURI: token.logoURI ?? null,
      name: token.name,
      symbol: token.symbol,
      decimals: token.decimals,
      priceUSD: token.priceUSD ?? null,
      marketCapUSD: token.marketCapUSD ?? null,
      volumeUSD24H: token.volumeUSD24H ?? null,
      updatedAt: token.updatedAt,
    }))
  }
  return res
}

/** FALLBACK_TOKENS as DB rows, for when neither the DB nor LI.FI is reachable. */
const getFallbackSelectTokens = (): SelectTokens => {
  const now = Date.now()
  const res: SelectTokens = {}
  for (const [chainId, fallbackTokensForChain] of FALLBACK_TOKENS.entries()) {
    if (!AVAILABLE_CHAINS.get(chainId)) {
      continue
    }
    const { family } = getChainProvider(chainId)
    res[chainId] = Array.from(fallbackTokensForChain.entries()).map(
      ([address, token]) => ({
        chainId,
        address: family === EVM_FAMILY ? getAddress(address) : address,
        logoURI: token.logoURI ?? null,
        name: token.name,
        symbol: token.symbol,
        decimals: token.decimals,
        priceUSD: token.priceUSD?.trim() ? token.priceUSD : null,
        marketCapUSD: token.marketCapUSD ?? null,
        volumeUSD24H: token.volumeUSD24H ?? null,
        updatedAt: now,
      }),
    )
  }
  return res
}

const convertFromLiFiToUpsert = (tokens: TokensResponse): UpsertTokens => {
  const now = Date.now()
  const res: UpsertTokens = {}

  for (const [chainId, tokensInChain] of Object.entries(tokens.tokens)) {
    for (const token of tokensInChain) {
      if (!res[chainId]) {
        res[chainId] = []
      }
      res[chainId].push({
        ...token,
        logoURI: token.logoURI?.trim(),
        priceUSD: token.priceUSD.trim().length === 0 ? null : token.priceUSD,
        updatedAt: now,
      })
    }
  }
  return res
}
