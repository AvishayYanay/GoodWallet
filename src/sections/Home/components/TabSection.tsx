"use client"

import { ManagePrivateBalanceButton } from "@/components/Bubble/ManagePrivateBalanceButton"
import { CryptoOnRampGuide } from "@/components/CryptoOnRampGuide/CryptoOnRampGuide"
import { Tab, Tabs } from "@/components/Snippet/Tabs/Tabs"
import { useTokenBalances } from "@/hooks/useTokenBalances"
import { useSodaBalances } from "@/lib/soda/useSodaBalances"

import { ActivityHistory } from "./ActivityHistory/ActivityHistory"
import { TokenList } from "./TokenList/TokenList"

export default function TabSection() {
  const { balances } = useTokenBalances()
  const { balances: sodaBalances } = useSodaBalances()
  const hasPrivateBalance = [...(sodaBalances?.values() ?? [])].some(
    (b) => (b.privateBalance ?? 0n) > 0n,
  )

  return (
    <div className="flex-1 px-6">
      <Tabs>
        <Tab tabPage="home" tabId="crypto">
          {/* Above the list and the empty-portfolio guide alike, locked or not: the drawer unlocks on demand. */}
          <div className="mb-3">
            <ManagePrivateBalanceButton variant="card" />
          </div>
          {!balances?.byUsdValue.length && !hasPrivateBalance ? (
            <CryptoOnRampGuide />
          ) : (
            <TokenList />
          )}
        </Tab>
        <Tab tabPage="home" tabId="activity">
          <ActivityHistory />
        </Tab>
      </Tabs>
    </div>
  )
}
