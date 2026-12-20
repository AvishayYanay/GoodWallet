"use client"

import { useState } from "react"
import { Button, Icon, Text } from "ui"
import { formatUnits } from "viem"

import { formatTokenAmount } from "@/components/Utils/tokenFormat"
import type { BubbleToken } from "@/lib/soda/config"
import { usePendingUnwraps } from "@/lib/soda/pendingUnwraps"
import { useSodaTokenBalance } from "@/lib/soda/useSodaBalances"
import { useTranslation } from "@/translations"

import styles from "./Bubble.module.css"
import { BubbleShieldDrawer, type ShieldMode } from "./BubbleShieldDrawer"
import { BubbleUnlockButton, BubbleUnlockError } from "./BubbleUnlockButton"
import { useBubbleUnlock } from "./useBubbleUnlock"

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
  const { unlock, isUnlocking, error } = useBubbleUnlock(token)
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
            <>
              <BubbleUnlockButton
                label={t.unlockShort}
                unlock={unlock}
                isUnlocking={isUnlocking}
                disabled={!client}
              />
              <BubbleUnlockError error={error} />
            </>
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
 * Home token-row add-on for Bubble tokens, under the row's total (public + private) balance: "incl. X private"
 * (opens Shield / Unshield) when there is a private balance, nothing when it is zero (the "Manage private balance"
 * action above the list covers shielding), otherwise a subtle "Unlock private" action.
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
  const { unlock, isUnlocking, error } = useBubbleUnlock(token)
  const [drawerMode, setDrawerMode] = useState<ShieldMode>()

  if (!client) return null

  const privateBalance = balance?.privateBalance
  // Nothing private to report; the drawer stays mounted while open (e.g. right after unshielding everything).
  const hideBadge = isOnboarded && privateBalance === 0n
  if (hideBadge && drawerMode === undefined) return null

  return (
    // Keep clicks inside the badge (and its drawer) from selecting the token row.
    <span
      className={styles.badgeStack}
      onClick={(e) => e.stopPropagation()}
      translate="no"
    >
      {!hideBadge && (
        <span className={styles.badge}>
          {isOnboarded ? (
            <button
              type="button"
              className={styles.linkButton}
              title={t.shieldUnshield}
              onClick={() =>
                setDrawerMode(privateBalance ? "unshield" : "shield")
              }
            >
              <Icon name="BsShieldLock" />
              {privateBalance == null
                ? "…"
                : t.includesPrivate(
                    formatBalance(privateBalance, token, displaySymbol),
                  )}
            </button>
          ) : (
            <BubbleUnlockButton
              label={t.unlockShort}
              unlock={unlock}
              isUnlocking={isUnlocking}
            />
          )}
        </span>
      )}
      {!isOnboarded && <BubbleUnlockError error={error} />}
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
