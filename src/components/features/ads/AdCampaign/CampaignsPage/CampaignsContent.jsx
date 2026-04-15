"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useIntegrations, useMetaAccounts, useMetaCampaigns } from "@/hooks";
import { useCampaigns } from "@/hooks/campaign";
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
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState(null);

  const metaIntegration = integrations?.find((i) => i.platform === "meta" && i.is_active);
  const isConnected = !!metaIntegration || metaAccounts.length > 0;

  useEffect(() => {
    if (metaAccounts.length > 0 && !selectedAccountId) {
      setSelectedAccountId(metaAccounts[0].id);
    }
  }, [metaAccounts, selectedAccountId]);

  const { campaigns: metaCampaigns, accountStatus, isLoading: metaLoading, error: metaError, mutate: mutateMeta } = useMetaCampaigns({
    adAccountId: selectedAccountId,
    datePreset,
  });
  const { campaigns: dbCampaigns, isLoading: dbLoading, mutate: mutateDb } = useCampaigns();

  const handleRefresh = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/campaigns/sync-meta", { method: "POST" });
      const data = await res.json();
      if (data.errors?.length) console.warn("[sync-meta]", data.errors);
      await Promise.all([mutateMeta(), mutateDb()]);
      setLastSynced(new Date());
    } catch (err) {
      console.error("[sync-meta]", err);
    }
    setSyncing(false);
  }, [mutateMeta, mutateDb]);

  const mergedCampaigns = useMemo(() => {
    const metaIds = new Set(metaCampaigns.map((c) => c.id));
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
        {isConnected && (
          <div className="flex flex-col items-end gap-1">
            <button
              onClick={handleRefresh}
              disabled={syncing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-slate hover:text-ink border border-slate/20 rounded-lg hover:bg-slate/5 transition-colors disabled:opacity-50"
            >
              <ArrowPathIcon className={`w-4 h-4 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Refresh"}
            </button>
            {lastSynced && (
              <p className="text-[11px] text-slate/50">
                Last synced {lastSynced.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}
              </p>
            )}
          </div>
        )}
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
