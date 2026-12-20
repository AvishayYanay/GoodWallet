"use client"

import { useCallback, useState } from "react"
import { Button, createToast, Icon, Text } from "ui"
import { formatUnits } from "viem"

import { formatTokenAmount } from "@/components/Utils/tokenFormat"
import { type BubbleToken, getBubbleNetwork } from "@/lib/soda/config"
import { usePendingUnwraps } from "@/lib/soda/pendingUnwraps"
import { useSodaTokenBalance } from "@/lib/soda/useSodaBalances"
import { toFriendlyTxError } from "@/sections/Send/utils/privateSendUx"
import { useTranslation } from "@/translations"

import styles from "./Bubble.module.css"
import { BubbleShieldDrawer, type ShieldMode } from "./BubbleShieldDrawer"

/** `unlock()` (Bubble onboarding: one signature) with a busy flag and a failure toast. */
export const useBubbleUnlock = (token: BubbleToken | undefined) => {
  const { translations } = useTranslation()
  const t = translations.bubble
  const txErrors = translations.send.txErrors
  const { unlock } = useSodaTokenBalance(
    token ? { chainId: token.chainId, address: token.underlying } : undefined,
  )
  const [isUnlocking, setIsUnlocking] = useState(false)
  const run = useCallback(async () => {
    setIsUnlocking(true)
    try {
      await unlock()
      return true
    } catch (e) {
      console.error("Bubble: unlock failed", e)
      const nativeSymbol = token
        ? (getBubbleNetwork(token.chainId)?.nativeSymbol ?? "")
        : ""
      createToast({
        message: `${t.unlockFailed}: ${toFriendlyTxError(e, txErrors, nativeSymbol).message}`,
        status: "error",
        autoClose: true,
      })
      return false
    } finally {
      setIsUnlocking(false)
    }
  }, [unlock, t, txErrors, token])
  return { unlock: run, isUnlocking }
}

const formatBalance = (value: bigint, token: BubbleToken, symbol: string) =>
  formatTokenAmount(formatUnits(value, token.underlyingDecimals), symbol)

/**
 * Public vs. private balance of one Bubble token, with Shield / Unshield actions that open the inline panel.
 */
export const BubbleBalanceSplit = ({
  token,
  symbol,
}: {
  token: BubbleToken
  symbol?: string
}) => {
  const t = useTranslation().translations.bubble
  const displaySymbol = symbol ?? token.underlyingSymbol
  const { client, balance, isOnboarded, isLoading } = useSodaTokenBalance({
    chainId: token.chainId,
    address: token.underlying,
  })
  const { unlock, isUnlocking } = useBubbleUnlock(token)
  const pending = usePendingUnwraps(
    token.chainId,
    client?.account,
    token.confidential,
  )
  const [drawerMode, setDrawerMode] = useState<ShieldMode>()

  const publicText =
    balance !== undefined
      ? formatBalance(balance.publicBalance, token, displaySymbol)
      : isLoading
        ? "…"
        : "—"

  return (
    <>
      <div className={styles.split}>
        <div className={styles.splitCell}>
          <div className={styles.splitCellHeader}>
            <Icon name="BsWallet2" />
            <Text style="12-400" color="text-secondary">
              {t.publicBalance}
            </Text>
          </div>
          <Text style="14-600" translate="no" truncate>
            {publicText}
          </Text>
        </div>
        <div className={styles.splitCell}>
          <div className={styles.splitCellHeader}>
            <Icon name={isOnboarded ? "BsShieldLock" : "BsLockFill"} />
            <Text style="12-400" color="text-secondary">
              {t.privateBalance}
            </Text>
          </div>
          {isOnboarded ? (
            <Text style="14-600" translate="no" truncate>
              {balance?.privateBalance != null
                ? formatBalance(balance.privateBalance, token, displaySymbol)
                : "…"}
            </Text>
          ) : (
            <button
              type="button"
              className={styles.linkButton}
              disabled={isUnlocking || !client}
              onClick={unlock}
            >
              <Icon name="BsUnlockFill" />
              {isUnlocking ? "…" : t.unlockShort}
            </button>
          )}
        </div>
      </div>

      <div className={styles.actions}>
        <Button
          variant="outlined"
          size="small"
          icon="BsShieldLock"
          text={t.shield}
          disabled={!client}
          onClick={() => setDrawerMode("shield")}
        />
        <Button
          variant="outlined"
          size="small"
          icon="BsUnlockFill"
          text={
            pending.length ? `${t.unshield} (${pending.length})` : t.unshield
          }
          disabled={!client}
          onClick={() => setDrawerMode("unshield")}
        />
      </div>

      <BubbleShieldDrawer
        open={drawerMode !== undefined}
        onClose={() => setDrawerMode(undefined)}
        token={token}
        symbol={displaySymbol}
        initialMode={drawerMode ?? "shield"}
      />
    </>
  )
}

/**
 * Home token-row add-on for Bubble tokens: "+ X private" (opens Shield / Unshield) when unlocked, otherwise a subtle
 * "Unlock private" action.
 */
export const BubblePrivateBadge = ({
  token,
  symbol,
}: {
  token: BubbleToken
  symbol?: string
}) => {
  const t = useTranslation().translations.bubble
  const displaySymbol = symbol ?? token.underlyingSymbol
  const { client, balance, isOnboarded } = useSodaTokenBalance({
    chainId: token.chainId,
    address: token.underlying,
  })
  const { unlock, isUnlocking } = useBubbleUnlock(token)
  const [drawerMode, setDrawerMode] = useState<ShieldMode>()

  if (!client) return null

  const privateBalance = balance?.privateBalance

  return (
    // Keep clicks inside the badge from selecting the token row.
    <span
      className={styles.badge}
      onClick={(e) => e.stopPropagation()}
      translate="no"
    >
      {isOnboarded ? (
        <button
          type="button"
          className={styles.linkButton}
          title={t.shieldUnshield}
          onClick={() => setDrawerMode(privateBalance ? "unshield" : "shield")}
        >
          <Icon name="BsShieldLock" />
          {privateBalance == null
            ? "…"
            : privateBalance > 0n
              ? `+ ${formatBalance(privateBalance, token, displaySymbol)} ${t.privateSuffix}`
              : t.shield}
        </button>
      ) : (
        <button
          type="button"
          className={styles.linkButton}
          disabled={isUnlocking}
          onClick={unlock}
        >
          <Icon name="BsLockFill" />
          {isUnlocking ? "…" : t.unlockShort}
        </button>
      )}
      <BubbleShieldDrawer
        open={drawerMode !== undefined}
        onClose={() => setDrawerMode(undefined)}
        token={token}
        symbol={displaySymbol}
        initialMode={drawerMode ?? "shield"}
      />
    </span>
  )
}
