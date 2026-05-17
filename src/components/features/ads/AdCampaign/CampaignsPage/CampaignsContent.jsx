"use client";

import { useState, useEffect, useMemo, useCallback } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useIntegrations, useMetaAccounts, useMetaCampaigns } from "@/hooks";
import { useCampaigns } from "@/hooks/campaign";
import AdAccountSwitcher from "../AdAccountSwitcher";
import CampaignsTabs from "./CampaignsTabs";
import CampaignsEmptyState from "./CampaignsEmptyState";
import MetaCampaignsTable from "./MetaCampaignsTable";
import DraftsTable from "./DraftsTable";

const DRAFT_STATUSES = new Set(["planning", "draft", "approved", "creatives_approved"]);

export default function CampaignsContent({ onSelectCampaign, selectedAccountId: selectedAccountIdProp, onSelectAccount }) {
  const { openPanel, triggerNewChat } = useWorkspace();
  const { integrations } = useIntegrations();
  const { accounts: metaAccounts, isLoading: accountsLoading } = useMetaAccounts();
  const [activeTab, setActiveTab] = useState("meta");
  const [internalAccountId, setInternalAccountId] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const [lastSynced, setLastSynced] = useState(null);

  const isControlled = selectedAccountIdProp !== undefined;
  const selectedAccountId = isControlled ? selectedAccountIdProp : internalAccountId;
  const setSelectedAccountId = isControlled ? (onSelectAccount || (() => {})) : setInternalAccountId;

  const metaIntegration = integrations?.find((i) => i.platform === "meta" && i.is_active);
  const isConnected = !!metaIntegration || metaAccounts.length > 0;

  useEffect(() => {
    if (metaAccounts.length === 0) return;
    const stillValid = selectedAccountId && metaAccounts.some((a) => a.id === selectedAccountId);
    if (!stillValid) {
      setSelectedAccountId(metaAccounts[0].id);
    }
  }, [metaAccounts, selectedAccountId, setSelectedAccountId]);

  const { campaigns: metaCampaigns, isLoading: metaLoading, error: metaError, mutate: mutateMeta } = useMetaCampaigns({
    adAccountId: selectedAccountId,
    datePreset: "maximum",
  });
  const { campaigns: dbCampaigns, isLoading: dbLoading, mutate: mutateDb } = useCampaigns();

  const drafts = useMemo(
    () => dbCampaigns.filter((c) => !c.meta_campaign_id && DRAFT_STATUSES.has(c.status)),
    [dbCampaigns],
  );

  const handleRefresh = useCallback(async () => {
    setSyncing(true);
    try {
      await fetch("/api/campaigns/sync-meta", { method: "POST" });
      await Promise.all([mutateMeta(), mutateDb()]);
      setLastSynced(new Date());
    } catch (err) {
      console.error("[sync-meta]", err);
    }
    setSyncing(false);
  }, [mutateMeta, mutateDb]);

  const counts = { meta: metaCampaigns.length, drafts: drafts.length };
  const isLoading = activeTab === "meta" ? metaLoading : dbLoading;

  return (
    <div>
      <div className="flex items-center justify-between">
        <CampaignsTabs activeTab={activeTab} onChange={setActiveTab} counts={counts} />
        {activeTab === "meta" && (
          <div className="pb-1 flex items-center gap-2">
            {isConnected && (
              <button
                type="button"
                onClick={handleRefresh}
                disabled={syncing}
                title={lastSynced ? `Last synced ${lastSynced.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : undefined}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs text-slate hover:text-ink border border-slate/20 rounded-md hover:bg-slate/5 transition-colors disabled:opacity-50"
              >
                <ArrowPathIcon className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Refresh"}
              </button>
            )}
            {isConnected && metaAccounts.length > 0 && (
              <AdAccountSwitcher
                accounts={metaAccounts}
                selectedAccountId={selectedAccountId}
                onSelect={setSelectedAccountId}
                isLoading={accountsLoading}
              />
            )}
          </div>
        )}
      </div>

      <div className="mt-6">
        {activeTab === "meta" ? (
          <MetaTabContent
            isConnected={isConnected}
            isLoading={isLoading}
            error={metaError}
            campaigns={metaCampaigns}
            onSelect={onSelectCampaign}
            onConnect={() => openPanel("settings")}
          />
        ) : (
          <DraftsTabContent
            isLoading={isLoading}
            drafts={drafts}
            onSelect={onSelectCampaign}
            onPush={onSelectCampaign}
            onStartChat={() => triggerNewChat?.()}
          />
        )}
      </div>
    </div>
  );
}

function MetaTabContent({ isConnected, isLoading, error, campaigns, onSelect, onConnect }) {
  if (!isConnected) {
    return <CampaignsEmptyState variant="metaNotConnected" action={{ label: "Connect Meta", onClick: onConnect }} />;
  }
  if (isLoading) {
    return (
      <div className="py-12 text-center">
        <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate">Loading campaigns...</p>
      </div>
    );
  }
  if (error && campaigns.length === 0) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-apricot mb-2">Failed to load campaigns</p>
        <p className="text-xs text-slate">{typeof error === "string" ? error : "Try refreshing or reconnecting Meta in Settings."}</p>
      </div>
    );
  }
  if (campaigns.length === 0) {
    return <CampaignsEmptyState variant="metaEmpty" />;
  }
  return <MetaCampaignsTable campaigns={campaigns} onSelect={onSelect} />;
}

function DraftsTabContent({ isLoading, drafts, onSelect, onPush, onStartChat }) {
  if (isLoading) {
    return (
      <div className="py-12 text-center">
        <div className="w-6 h-6 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate">Loading drafts...</p>
      </div>
    );
  }
  if (drafts.length === 0) {
    return <CampaignsEmptyState variant="draftsEmpty" action={{ label: "Start a chat", onClick: onStartChat }} />;
  }
  return <DraftsTable drafts={drafts} onSelect={onSelect} onPush={onPush} />;
}
