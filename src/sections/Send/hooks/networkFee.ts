import { formatUnits, parseUnits } from "viem"

import { getChainProvider } from "@/chain/provider/provider"
import { EVM_FAMILY } from "@/chain/types"
import {
  formatTokenAmount,
  formatTokenPrice,
} from "@/components/Utils/tokenFormat"
import { useTokenBalances } from "@/hooks/useTokenBalances"
import { FALLBACK_GAS } from "@/lib/soda/client"
import { useSelectedCurrency } from "@/stores/currencyStore"

import { useBroadcastOptions, usePrivateSendPlan } from "./evmTransaction"
import {
  useAmountLimits,
  usePrivateSendState,
  useSelectedTokens,
} from "./transaction"

/** Shown when the fee cannot be priced yet; a Celo private send costs about this much. */
export const DEFAULT_FEE_HINT = "$0.01"

/**
 * Network fee + low-gas state for the Send form, computed without simulating the public transfer on every
 * keystroke: a private send prices its Bubble plan (approve + wrap + transfer gas), a public send relies on the
 * fee check `useAmountLimits` already runs.
 */
export const useNetworkFee = () => {
  const {
    selectedToken,
    selectedTokenBalance,
    selectedNativeToken,
    selectedNativeTokenBalance,
  } = useSelectedTokens()
  const { balances, prices } = useTokenBalances()
  const selectedCurrency = useSelectedCurrency()
  const amountLimits = useAmountLimits()
  const { isPrivateActive } = usePrivateSendState()
  const { data: privatePlan } = usePrivateSendPlan()
  const { data: broadcastOptions } = useBroadcastOptions()

  const isEvm =
    !!selectedToken &&
    getChainProvider(selectedToken.chainId).family === EVM_FAMILY
  const nativeSymbol = selectedNativeToken?.symbol ?? ""

  if (!isEvm || !selectedToken || !selectedNativeToken || !balances) {
    return {
      isEvm,
      isLow: false,
      nativeSymbol,
      feeText: undefined,
      feeHint: DEFAULT_FEE_HINT,
    }
  }

  const nativeUnits = parseUnits(
    selectedNativeTokenBalance?.amount ?? "0",
    selectedNativeToken.decimals,
  )

  const maxFeePerGas =
    broadcastOptions &&
    (broadcastOptions.type === 0
      ? broadcastOptions.gasPrice
      : broadcastOptions.maxFeePerGas)
  const requiredGas = isPrivateActive
    ? (privatePlan?.totalGas ?? FALLBACK_GAS.confidentialTransfer)
    : undefined
  const maxGasCost =
    requiredGas !== undefined && maxFeePerGas !== undefined
      ? requiredGas * maxFeePerGas
      : undefined

  const hasPublicTokenBalance =
    !!selectedTokenBalance && Number(selectedTokenBalance.amount) > 0
  const isLow =
    nativeUnits === 0n ||
    (isPrivateActive
      ? maxGasCost !== undefined && nativeUnits < maxGasCost
      : // useAmountLimits caps the amount at 0 when the native balance cannot pay the fee.
        amountLimits?.maxAmount === "0" && hasPublicTokenBalance)

  const nativePriceUsd = prices?.getBy(selectedNativeToken)
  const feeNative =
    maxGasCost !== undefined
      ? formatUnits(maxGasCost, selectedNativeToken.decimals)
      : undefined
  const feeUsd =
    feeNative !== undefined && nativePriceUsd !== undefined
      ? Number(feeNative) * Number(nativePriceUsd)
      : undefined
  const feeFiatText =
    feeUsd !== undefined && selectedCurrency.usdExchangeRate > 0
      ? formatTokenPrice(feeUsd, selectedCurrency)
      : undefined
  const feeText =
    feeNative !== undefined
      ? `${formatTokenAmount(feeNative, nativeSymbol)}${feeFiatText ? ` (${feeFiatText})` : ""}`
      : undefined

  return {
    isEvm,
    isLow,
    nativeSymbol,
    /** Max fee of the private send, e.g. "0.05 CELO ($0.02)". */
    feeText,
    /** Fiat value of the max fee, or a conservative default. */
    feeHint: feeFiatText ?? DEFAULT_FEE_HINT,
  }
}
