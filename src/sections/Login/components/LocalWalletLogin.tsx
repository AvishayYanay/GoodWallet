"use client"

import { useState } from "react"
import { HDNodeWallet, Mnemonic, Wallet } from "ethers/wallet"
import { Button, createToast, Text } from "ui"

import { useTranslation } from "translations"
import { getPrivateKeySession } from "@/login/adapters/privatekey"
import { useSessionContext } from "@/login/hooks/context"
import type { ISignerSession } from "@/login/types"

type Mode = "menu" | "import" | "create"

const HEX_KEY = /^(0x)?[0-9a-fA-F]{64}$/

/**
 * The EVM private key (hex, no 0x) a secret stands for: a raw 32-byte hex key as is, a BIP-39 phrase through the
 * standard Ethereum path m/44'/60'/0'/0/0 (same address as MetaMask). `undefined` when the secret is neither.
 */
const toEvmPrivateKey = (secret: string): string | undefined => {
  const trimmed = secret.trim()
  if (HEX_KEY.test(trimmed)) {
    const hex = trimmed.replace(/^0x/, "").toLowerCase()
    try {
      new Wallet(hex) // rejects 0 and keys >= the curve order
      return hex
    } catch {
      return undefined
    }
  }
  const phrase = trimmed.toLowerCase().split(/\s+/).join(" ")
  if (![12, 15, 18, 21, 24].includes(phrase.split(" ").length)) return undefined
  if (!Mnemonic.isValidMnemonic(phrase)) return undefined
  return HDNodeWallet.fromPhrase(phrase).privateKey.slice(2)
}

/** 32 random bytes from the browser CSPRNG, as hex. */
const generatePrivateKey = (): string => {
  for (;;) {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(
      "",
    )
    try {
      new Wallet(hex)
      return hex
    } catch {
      // Astronomically unlikely out-of-range key: draw again.
    }
  }
}

/**
 * The private key is both the pinned EVM key and the master seed the other chains (BTC, DOGE, SOL, XRP) are
 * derived from, so re-importing the same secret restores the same wallet on every chain.
 */
const createLocalSession = (evmPrivateKey: string, authProvider: string) =>
  getPrivateKeySession(
    evmPrivateKey,
    "local",
    authProvider,
    undefined,
    undefined,
    { evmPrivateKey },
  )

/**
 * "Import wallet (private key / seed)" and "Create fresh wallet": a GoodWallet private-key session built entirely in
 * the browser, for deployments without Web3Auth OAuth. Nothing is sent anywhere; the session is stored like any
 * other GoodWallet private-key session (localStorage) and cleared on logout.
 */
export const LocalWalletLogin = ({
  showDivider = true,
}: {
  /** Separator from the OAuth buttons above (omit when there are none). */
  showDivider?: boolean
}) => {
  const { translations } = useTranslation()
  const t = translations.login.localWallet
  const { setSession } = useSessionContext()

  const [mode, setMode] = useState<Mode>("menu")
  const [secret, setSecret] = useState("")
  const [preview, setPreview] = useState<ISignerSession>()
  const [createdKey, setCreatedKey] = useState<string>()
  const [saved, setSaved] = useState(false)
  const [busy, setBusy] = useState(false)

  const reset = () => {
    setMode("menu")
    setSecret("")
    setPreview(undefined)
    setCreatedKey(undefined)
    setSaved(false)
  }

  const withBusy = async (task: () => Promise<void>) => {
    setBusy(true)
    try {
      await task()
    } catch (e) {
      console.error("Local wallet login failed", e)
      createToast({
        message: translations.login.failedNotification,
        status: "error",
        autoClose: true,
      })
    } finally {
      setBusy(false)
    }
  }

  const evmKey = mode === "import" ? toEvmPrivateKey(secret) : undefined
  const showInvalid = mode === "import" && secret.trim().length > 0 && !evmKey

  if (mode === "menu") {
    return (
      <div className="flex flex-col gap-3">
        {showDivider && (
          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-[var(--token-border)]" />
            <Text style="12-400" color="text-secondary">
              {t.divider}
            </Text>
            <div className="flex-1 h-px bg-[var(--token-border)]" />
          </div>
        )}
        <Button
          variant="outlined"
          full
          icon="BsWallet2"
          text={t.importWallet}
          onClick={() => setMode("import")}
        />
        <Button
          variant="outlined"
          full
          icon="BsPlusCircle"
          text={t.createWallet}
          onClick={() => {
            setCreatedKey(generatePrivateKey())
            setMode("create")
          }}
        />
      </div>
    )
  }

  if (mode === "import") {
    return (
      <div className="flex flex-col gap-3">
        <Text style="18-600" align="center">
          {t.importTitle}
        </Text>
        <Text style="12-400" color="text-secondary" align="center">
          {t.importDescription}
        </Text>
        <textarea
          className="w-full rounded-xl p-3 bg-[var(--token-bg-input)] border border-[var(--token-border)] text-sm font-mono outline-none resize-none"
          rows={3}
          value={secret}
          placeholder={t.importPlaceholder}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label={t.importPlaceholder}
          disabled={busy}
          onChange={(e) => {
            setSecret(e.currentTarget.value)
            setPreview(undefined)
          }}
        />
        {showInvalid && (
          <Text style="12-400" color="error">
            {t.invalidSecret}
          </Text>
        )}
        {preview && (
          <div className="flex flex-col gap-1">
            <Text style="12-400" color="text-secondary">
              {t.derivedAddress}
            </Text>
            <Text style="14-600" translate="no">
              <span className="break-all font-mono">
                {preview.signer.EVM.address}
              </span>
            </Text>
          </div>
        )}
        <Button
          variant="solid"
          full
          text={t.continue}
          loading={busy}
          disabled={!evmKey}
          onClick={() =>
            withBusy(async () => {
              if (!evmKey) return
              if (!preview) {
                // First step: show the address so the user can check it before signing in.
                setPreview(await createLocalSession(evmKey, "local_import"))
                return
              }
              setSecret("")
              setSession(preview)
            })
          }
        />
        <Button
          variant="ghost"
          full
          text={t.back}
          disabled={busy}
          onClick={reset}
        />
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <Text style="18-600" align="center">
        {t.createTitle}
      </Text>
      <Text style="12-400" color="warning" align="center">
        {t.createWarning}
      </Text>
      <Text style="12-400" color="text-secondary">
        {t.secretLabel}
      </Text>
      <div className="w-full rounded-xl p-3 bg-[var(--token-bg-input)] border border-[var(--token-border)] text-sm font-mono break-all select-all">
        {createdKey}
      </div>
      <div className="flex justify-center">
        <Button
          variant="pill"
          icon="BsCopy"
          text={t.copy}
          copyValue={createdKey}
        />
      </div>
      <label className="flex items-center gap-2 text-sm cursor-pointer">
        <input
          type="checkbox"
          checked={saved}
          onChange={(e) => setSaved(e.currentTarget.checked)}
        />
        {t.savedConfirmation}
      </label>
      <Button
        variant="solid"
        full
        text={t.continue}
        loading={busy}
        disabled={!saved || !createdKey}
        onClick={() =>
          withBusy(async () => {
            if (!createdKey) return
            const session = await createLocalSession(createdKey, "local_create")
            setCreatedKey(undefined)
            setSession(session)
          })
        }
      />
      <Button
        variant="ghost"
        full
        text={t.back}
        disabled={busy}
        onClick={reset}
      />
    </div>
  )
}
