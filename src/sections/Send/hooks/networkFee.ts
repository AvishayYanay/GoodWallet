import { formatUnits, parseUnits } from "viem"

import { getChainProvider } from "@/chain/provider/provider"
import { EVM_FAMILY } from "@/chain/types"
import {
  formatTokenAmount,
  formatTokenPrice,
} from "@/components/Utils/tokenFormat"
import { useTokenBalances } from "@/hooks/useTokenBalances"
import {
  DEFAULT_PRIVATE_SEND_STEPS,
  effectiveGasPrice,
  expectedNetworkFee,
  requiredNativeBalance,
} from "@/lib/soda/fees"
import { useSelectedCurrency } from "@/stores/currencyStore"

import {
  useBroadcastOptions,
  useNetworkGasPrice,
  usePrivateSendPlan,
} from "./evmTransaction"
import {
  useAmountLimits,
  usePrivateSendState,
  useSelectedTokens,
} from "./transaction"

/** Shown when the fee cannot be priced yet; a Celo private send costs about this much. */
export const DEFAULT_FEE_HINT = "$0.01"

/**
 * Network fee + low-gas state for the Send form, computed without simulating the public transfer on every
 * keystroke. A private send prices its Bubble plan:
 * - the fee shown is the expected gas of each step (approve / shield / transfer) at the network's current gas price;
 * - "low gas" compares the native balance with what broadcasting the steps in order really requires (see
 *   `requiredNativeBalance`), never with the sum of every step's worst-case limit at the max fee.
 * A public send relies on the fee check `useAmountLimits` already runs.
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
  const { data: networkGasPrice } = useNetworkGasPrice(isPrivateActive)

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
      neededHint: undefined,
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
  const steps = isPrivateActive
    ? (privatePlan?.steps ?? DEFAULT_PRIVATE_SEND_STEPS)
    : undefined
  const expectedFee =
    steps && maxFeePerGas !== undefined
      ? expectedNetworkFee(
          steps,
          effectiveGasPrice(maxFeePerGas, networkGasPrice),
        )
      : undefined
  const requiredBalance =
    steps && maxFeePerGas !== undefined
      ? requiredNativeBalance(steps, maxFeePerGas)
      : undefined

  const hasPublicTokenBalance =
    !!selectedTokenBalance && Number(selectedTokenBalance.amount) > 0
  const isLow =
    nativeUnits === 0n ||
    (isPrivateActive
      ? requiredBalance !== undefined && nativeUnits < requiredBalance
      : !!amountLimits?.isGasInsufficient && hasPublicTokenBalance)

  const nativePriceUsd = prices?.getBy(selectedNativeToken)
  const toFiatText = (units: bigint | undefined) => {
    if (
      units === undefined ||
      nativePriceUsd === undefined ||
      selectedCurrency.usdExchangeRate <= 0
    ) {
      return undefined
    }
    const usd =
      Number(formatUnits(units, selectedNativeToken.decimals)) *
      Number(nativePriceUsd)
    return Number.isFinite(usd)
      ? formatTokenPrice(usd, selectedCurrency)
      : undefined
  }

  const feeFiatText = toFiatText(expectedFee)
  const feeText =
    expectedFee !== undefined
      ? `≈ ${formatTokenAmount(formatUnits(expectedFee, selectedNativeToken.decimals), nativeSymbol)}${feeFiatText ? ` (${feeFiatText})` : ""}`
      : undefined

  return {
    isEvm,
    isLow,
    nativeSymbol,
    /** Expected fee of the private send, e.g. "≈ 0.08 CELO ($0.03)". */
    feeText,
    /** Fiat value of the expected fee, or a conservative default. */
    feeHint: feeFiatText ?? DEFAULT_FEE_HINT,
    /** Fiat value of the native balance the private send needs to broadcast every step (for the low-gas banner). */
    neededHint: toFiatText(requiredBalance),
    /** Native units the private send needs to broadcast every step. */
    requiredBalance,
    /** Expected fee in native units. */
    expectedFee,
  }
}
