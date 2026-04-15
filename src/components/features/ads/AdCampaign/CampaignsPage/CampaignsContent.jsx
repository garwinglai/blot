"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { GlowEffect } from "@/components/ui";
import { useIntegrations, useMetaAccounts, useMetaCampaigns } from "@/hooks";
import { useCampaigns } from "@/hooks/campaign";
import { GLOW_COLORS } from "@/constants/glowColors";
import CampaignFilters from "./CampaignFilters";
import CampaignList from "./CampaignList";
import EmptyState from "./EmptyState";
import AdAccountSwitcher from "../AdAccountSwitcher";
import DatePresetFilter from "../DatePresetFilter";

export default function CampaignsContent({ onSelectCampaign }) {
  const { openPanel } = useWorkspace();
  const { integrations } = useIntegrations();
  const { accounts: metaAccounts, isLoading: accountsLoading } = useMetaAccounts();
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [datePreset, setDatePreset] = useState("maximum");
  const [activeFilter, setActiveFilter] = useState("all");
  const [isButtonHovered, setIsButtonHovered] = useState(false);

  const metaIntegration = integrations?.find((i) => i.platform === "meta" && i.is_active);
  const isConnected = !!metaIntegration || metaAccounts.length > 0;

  useEffect(() => {
    if (metaAccounts.length > 0 && !selectedAccountId) {
      setSelectedAccountId(metaAccounts[0].id);
    }
  }, [metaAccounts, selectedAccountId]);

  // Fetch from both sources: Meta API (live campaigns with metrics) + our DB (all stages)
  const { campaigns: metaCampaigns, accountStatus, isLoading: metaLoading, error: metaError } = useMetaCampaigns({
    adAccountId: selectedAccountId,
    datePreset,
  });
  const { campaigns: dbCampaigns, isLoading: dbLoading } = useCampaigns();

  // Merge: Meta campaigns (rich metrics) take priority, then add DB-only campaigns (planning/draft/approved)
  const mergedCampaigns = useMemo(() => {
    const metaIds = new Set(metaCampaigns.map((c) => c.id));

    // DB campaigns that are NOT yet on Meta (pre-launch stages)
    const dbOnly = dbCampaigns
      .filter((c) => !c.meta_campaign_id || !metaIds.has(c.meta_campaign_id))
      .map((c) => ({
        id: c.id,
        name: c.name,
        status: c.status === "live" ? "ACTIVE" : c.status === "paused" ? "PAUSED" : c.status.toUpperCase(),
        effectiveStatus: null,
        hasIssues: false,
        issuesInfo: null,
        insights: null,
        _dbStatus: c.status,
        _isDbOnly: true,
      }));

    return [...dbOnly, ...metaCampaigns];
  }, [metaCampaigns, dbCampaigns]);

  const isLoading = metaLoading || dbLoading;

  const filteredCampaigns =
    activeFilter === "all"
      ? mergedCampaigns
      : mergedCampaigns.filter((c) => c.status.toLowerCase() === activeFilter || c._dbStatus === activeFilter);

  return (
    <div className="py-6">
      <header className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-semibold text-ink mb-2">Campaigns</h1>
          <p className="text-slate">View and manage your ad campaigns</p>
        </div>
        <div className="flex items-center gap-3">
          <div
            className="relative inline-block"
            onMouseEnter={() => setIsButtonHovered(true)}
            onMouseLeave={() => setIsButtonHovered(false)}
          >
            <GlowEffect
              colors={GLOW_COLORS}
              mode="rotate"
              blur="medium"
              duration={isButtonHovered ? 1 : 5}
              scale={isButtonHovered ? 1.1 : 1}
              className="rounded-lg transition-transform duration-300"
            />
            <Link
              href="/home"
              className="relative inline-flex items-center gap-2 px-4 py-2 bg-ink text-white text-sm font-medium rounded-lg hover:bg-ink/90 transition-colors"
            >
              <PlusIcon className="w-4 h-4" />
              New Campaign
            </Link>
          </div>
        </div>
      </header>

      {!isConnected && dbCampaigns.length === 0 ? (
        <EmptyState type="not-connected" onConnectMeta={() => openPanel("settings")} />
      ) : isLoading ? (
        <div className="py-12 text-center">
          <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate">Loading campaigns...</p>
        </div>
      ) : metaError && dbCampaigns.length === 0 ? (
        <div className="py-12 text-center">
          <p className="text-red-600 mb-2">Failed to load campaigns</p>
          <p className="text-sm text-slate mb-4">{metaError}</p>
          {typeof metaError === "string" && metaError.toLowerCase().includes("reconnect") && (
            <button onClick={() => openPanel("settings")} className="text-sm text-plum hover:underline">
              Go to Settings to reconnect
            </button>
          )}
        </div>
      ) : mergedCampaigns.length === 0 ? (
        <EmptyState type="no-campaigns" />
      ) : (
        <>
          {isConnected && (
            <div className="mb-4">
              <DatePresetFilter value={datePreset} onChange={setDatePreset} />
            </div>
          )}
          <div className="flex items-center justify-between mb-6">
            <CampaignFilters
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
              campaigns={mergedCampaigns}
            />
            {isConnected && (
              <AdAccountSwitcher
                accounts={metaAccounts}
                selectedAccountId={selectedAccountId}
                onSelect={setSelectedAccountId}
                isLoading={accountsLoading}
              />
            )}
          </div>
          <CampaignList
            campaigns={filteredCampaigns}
            sortByStatus={activeFilter === "all"}
            accountStatus={accountStatus}
            onSelectCampaign={onSelectCampaign}
          />
        </>
      )}
    </div>
  );
}
