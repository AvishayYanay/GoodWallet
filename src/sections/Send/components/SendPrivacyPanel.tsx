"use client"

import { useEffect, useRef } from "react"
import { Icon, Text } from "ui"

import bubbleStyles from "@/components/Bubble/Bubble.module.css"
import { BubbleBalanceSplit } from "@/components/Bubble/BubbleBalanceSplit"
import {
  BubbleUnlockButton,
  BubbleUnlockError,
} from "@/components/Bubble/BubbleUnlockButton"
import { useBubbleUnlock } from "@/components/Bubble/useBubbleUnlock"
import { useTranslation } from "@/translations"

import { setIsPrivate, useFormSnapshot } from "../hooks/form"
import { usePrivateSendState, useSelectedTokens } from "../hooks/transaction"

/**
 * "Send privately (Bubble ERC-7984)" toggle plus the public / private balance split with Shield / Unshield.
 * Renders nothing unless the selected token is a supported Celo Bubble token.
 */
export const SendPrivacyPanel = () => {
  const t = useTranslation().translations.bubble
  const { isPrivate, tokenId } = useFormSnapshot()
  const { selectedToken } = useSelectedTokens()
  const { isSupported, bubbleToken, soda, publicUnits, privateUnits } =
    usePrivateSendState()
  const { unlock, isUnlocking, error } = useBubbleUnlock(bubbleToken)

  // With no public balance but a private one, a public send cannot succeed: switch to private once per token
  // (the user can still turn it off).
  const autoEnabledFor = useRef<string>(undefined)
  const tokenKey = tokenId ? `${tokenId.chainId}:${tokenId.address}` : undefined
  useEffect(() => {
    if (!isSupported || !tokenKey || autoEnabledFor.current === tokenKey) return
    if (publicUnits === 0n && privateUnits !== null && privateUnits > 0n) {
      autoEnabledFor.current = tokenKey
      if (!isPrivate) setIsPrivate(true)
    }
  }, [isSupported, tokenKey, publicUnits, privateUnits, isPrivate])

  if (!isSupported || !bubbleToken) return null

  const onToggle = async () => {
    const next = !isPrivate
    setIsPrivate(next)
    if (next && !soda.isOnboarded) {
      // Onboarding is one signature; the send would otherwise do it itself, but unlocking now shows the private
      // balance before the user commits to an amount.
      await unlock()
    }
  }

  const privateOnly =
    isPrivate &&
    publicUnits === 0n &&
    privateUnits !== null &&
    privateUnits > 0n

  return (
    <div className={bubbleStyles.panel}>
      <div className={bubbleStyles.row}>
        <div className={bubbleStyles.rowLabel}>
          <Icon name="BsShieldLock" size="big" />
          <div className={bubbleStyles.rowLabelText}>
            <Text style="14-600">{`${t.sendPrivately} (Bubble ERC-7984)`}</Text>
            <Text style="12-400" color="text-secondary">
              {t.sendPrivatelyHint}
            </Text>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isPrivate}
          aria-label={t.sendPrivately}
          className={`${bubbleStyles.switch} ${isPrivate ? bubbleStyles.switchOn : ""}`}
          disabled={isUnlocking || !soda.client}
          onClick={onToggle}
        />
      </div>

      {isPrivate && !soda.isOnboarded && (
        <>
          <BubbleUnlockButton
            label={t.unlock}
            unlock={unlock}
            isUnlocking={isUnlocking}
            disabled={!soda.client}
          />
          <BubbleUnlockError error={error} />
        </>
      )}

      {privateOnly && (
        <Text style="12-400" color="text-secondary">
          {t.privateOnlyNotice}
        </Text>
      )}

      <BubbleBalanceSplit token={bubbleToken} symbol={selectedToken?.symbol} />
    </div>
  )
}
