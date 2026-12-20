"use client"

import { Icon, Text } from "ui"

import { useRouteTransition } from "@/hooks/useRouteTransition"
import { useTranslation } from "@/translations"

import { useNetworkFee } from "../../hooks/networkFee"
import styles from "./PrivateSend.module.css"

/** Amber "Add a little CELO for the network fee" banner with a Top up shortcut to Receive. */
export const LowGasBanner = () => {
  const { translations, locale } = useTranslation()
  const t = translations.bubble.privateSend
  const { isLow, nativeSymbol, feeHint } = useNetworkFee()
  const gotoReceive = useRouteTransition(`/${locale}/receive`)

  if (!isLow || !nativeSymbol) return null

  return (
    <div className={styles.root}>
      <div className={styles.lowGas} role="alert">
        <span className={styles.lowGasIcon}>
          <Icon name="BsFuelPump" />
        </span>
        <div className={styles.lowGasText}>
          <Text style="14-600" color="--pv-amber">
            {t.lowGasTitle(nativeSymbol)}
          </Text>
          <Text style="12-400" color="text-soft" translate="no">
            {t.lowGasSubtitle(feeHint, nativeSymbol)}
          </Text>
        </div>
        <button
          type="button"
          className={styles.topUpButton}
          onClick={gotoReceive}
        >
          {t.topUp}
        </button>
      </div>
    </div>
  )
}
