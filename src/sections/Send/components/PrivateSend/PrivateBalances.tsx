"use client"

import { Icon, type IconName, Text } from "ui"
import { formatUnits } from "viem"

import { useBubbleUnlock } from "@/components/Bubble/BubbleBalanceSplit"
import { formatTokenAmount } from "@/components/Utils/tokenFormat"
import { useTranslation } from "@/translations"

import { useFormSnapshot } from "../../hooks/form"
import {
  useAmountUnits,
  usePrivateSendState,
  useSelectedTokens,
} from "../../hooks/transaction"
import {
  classifyPrivateReadiness,
  type PrivateReadiness,
} from "../../utils/privateSendUx"
import styles from "./PrivateSend.module.css"

const CUE: Record<
  PrivateReadiness,
  { className: string; icon: IconName; color: `--${string}` }
> = {
  ready: {
    className: styles.cueReady,
    icon: "BsCheckCircleFill",
    color: "--pv-green",
  },
  needsShield: {
    className: styles.cueShort,
    icon: "BsShieldLock",
    color: "--pv-slate",
  },
  insufficient: {
    className: styles.cueInsufficient,
    icon: "BsExclamationCircleFill",
    color: "--pv-red",
  },
  locked: {
    className: styles.cueShort,
    icon: "BsLockFill",
    color: "--pv-slate",
  },
}

/**
 * Public vs. private balance of the selected Bubble token as two distinctly framed pills, plus (with "Send
 * privately" on) whether the send takes 1 step (private balance covers it) or 2 (shield first).
 */
export const PrivateBalances = () => {
  const t = useTranslation().translations.bubble.privateSend
  const { isPrivate } = useFormSnapshot()
  const { selectedToken } = useSelectedTokens()
  const { isSupported, bubbleToken, soda, publicUnits, privateUnits } =
    usePrivateSendState()
  const { unlock, isUnlocking } = useBubbleUnlock(bubbleToken)
  const amountUnits = useAmountUnits()

  if (!isSupported || !bubbleToken || !selectedToken) return null

  const format = (value: bigint) =>
    formatTokenAmount(
      formatUnits(value, selectedToken.decimals),
      selectedToken.symbol,
    )
  const publicText =
    publicUnits !== undefined ? format(publicUnits) : soda.isLoading ? "…" : "—"

  // `null` private units while unlocked means "still decrypting": no cue until it is known.
  const readiness =
    publicUnits === undefined
      ? undefined
      : !soda.isOnboarded
        ? "locked"
        : privateUnits === null
          ? undefined
          : classifyPrivateReadiness({
              amount: amountUnits ?? 0n,
              publicBalance: publicUnits,
              privateBalance: privateUnits,
            })
  const cueText: Record<PrivateReadiness, string> = {
    ready: t.readyOneStep,
    needsShield: t.shortTwoSteps,
    insufficient: t.insufficient,
    locked: t.lockedCue,
  }

  return (
    <div className={styles.root}>
      <div className={styles.split}>
        <div className={`${styles.pill} ${styles.pillPublic}`}>
          <div className={styles.pillHeader}>
            <Icon name="BsGlobe" size="small" />
            <Text style="12-600" color="--pv-slate">
              {t.publicLabel}
            </Text>
          </div>
          <Text style="14-600" translate="no" truncate>
            {publicText}
          </Text>
        </div>

        <div className={`${styles.pill} ${styles.pillPrivate}`}>
          <div className={styles.pillHeader}>
            <Icon
              name={soda.isOnboarded ? "BsShieldLock" : "BsLockFill"}
              size="small"
            />
            <Text style="12-600" color="--pv-cyan-soft">
              {t.privateLabel}
            </Text>
          </div>
          {soda.isOnboarded ? (
            <Text style="14-600" translate="no" truncate>
              {privateUnits !== null ? format(privateUnits) : "…"}
            </Text>
          ) : (
            <button
              type="button"
              className={styles.unlockLink}
              disabled={isUnlocking || !soda.client}
              onClick={unlock}
            >
              <Icon name="BsUnlockFill" size="small" />
              {isUnlocking ? "…" : t.unlock}
            </button>
          )}
        </div>
      </div>

      {isPrivate && readiness && (
        <div
          className={`${styles.cue} ${CUE[readiness].className}`}
          role="status"
        >
          <Icon name={CUE[readiness].icon} size="small" />
          <Text style="12-600" color={CUE[readiness].color}>
            {cueText[readiness]}
          </Text>
        </div>
      )}
    </div>
  )
}
