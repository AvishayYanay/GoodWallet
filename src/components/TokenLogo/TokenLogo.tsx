"use client"
import { useEffect, useState } from "react"
import Image, { type ImageProps } from "next/image"
import type { ChainId } from "@lifi/sdk"
import { ChainIcons, Logos } from "ui"

import { getChainIcon } from "../Typo/ChainIcon"
import { getBuiltInTokenLogo, getTokenMonogram } from "./goodDollarTokens"
import styles from "./TokenLogo.module.css"

type TokenLogoProps = {
  chainId: ChainId
  address: string
  showChainBadge?: boolean
  /** Used for the monogram placeholder when the remote logo cannot load (defaults to `alt`). */
  symbol?: string
} & Pick<ImageProps, "width" | "height" | "alt" | "style">

/** Local G$ icon: the GoodDollar mark in white on GoodDollar blue. */
const GoodDollarIcon = ({ size, alt }: { size: number; alt?: string }) => (
  <span
    role="img"
    aria-label={alt || "G$"}
    className={styles.goodDollarIcon}
    style={{ width: size, height: size }}
  >
    <span
      className={styles.goodDollarMark}
      style={{
        maskImage: `url(${Logos.goodDollarLogo.src})`,
        WebkitMaskImage: `url(${Logos.goodDollarLogo.src})`,
      }}
    />
  </span>
)

/** Local CELO icon: Celo's interlocking rings in onyx on Celo yellow. */
const CeloIcon = ({ size, alt }: { size: number; alt?: string }) => (
  <svg
    role="img"
    aria-label={alt || "CELO"}
    width={size}
    height={size}
    viewBox="0 0 32 32"
    className={styles.builtInIcon}
    xmlns="http://www.w3.org/2000/svg"
  >
    <circle cx="16" cy="16" r="16" fill="#FCFF52" />
    <g fill="none" stroke="#000" strokeWidth="2.4">
      <circle cx="13.2" cy="18.8" r="6.2" />
      <circle cx="18.8" cy="13.2" r="6.2" />
    </g>
  </svg>
)

/** Neutral monogram shown when a remote logo fails (instead of a "?"). */
const MonogramIcon = ({ size, label }: { size: number; label?: string }) => {
  const text = getTokenMonogram(label)
  return (
    <span
      role="img"
      aria-label={label || text}
      className={styles.monogram}
      style={{
        width: size,
        height: size,
        fontSize: Math.round(size * (text.length > 2 ? 0.3 : 0.38)),
      }}
    >
      {text}
    </span>
  )
}

export const TokenLogo = ({
  showChainBadge = true,
  chainId,
  address,
  symbol,
  width,
  height,
  alt,
  style,
}: TokenLogoProps) => {
  const [imageError, setImageError] = useState(false)
  const [imageLoaded, setImageLoaded] = useState(false)

  useEffect(() => {
    setImageError(false)
    setImageLoaded(false)
  }, [address, chainId])

  const imageWidth = Number(width ?? 32)
  const imageHeight = Number(height ?? 32)
  const imageSrc = `/api/tokens/${address}/${chainId}/logo`
  const builtIn = getBuiltInTokenLogo(chainId, address)

  const chainIconName = getChainIcon(chainId)
  const chainIconSrc =
    chainIconName in ChainIcons
      ? ChainIcons[chainIconName as keyof typeof ChainIcons]
      : null

  return (
    <div className={styles.wrapper}>
      {builtIn === "gooddollar" ? (
        <GoodDollarIcon size={imageWidth} alt={alt} />
      ) : builtIn === "celo" ? (
        <CeloIcon size={imageWidth} alt={alt} />
      ) : imageError ? (
        <MonogramIcon
          size={imageWidth}
          label={symbol ?? (typeof alt === "string" ? alt : undefined)}
        />
      ) : (
        <Image
          className={imageLoaded ? styles.tokenImage : styles.tokenImageLoading}
          style={style}
          src={imageSrc}
          alt={alt ?? ""}
          unoptimized
          width={imageWidth}
          height={imageHeight}
          onLoad={() => setImageLoaded(true)}
          onError={() => setImageError(true)}
        />
      )}
      {showChainBadge && chainIconSrc && (
        <div className={styles.badge}>
          <Image
            src={chainIconSrc}
            alt={`chain ${chainId}`}
            width={15}
            height={15}
            className={styles.badgeImage}
            unoptimized
          />
        </div>
      )}
    </div>
  )
}
