"use client";

import { useState, useEffect, useCallback } from "react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useIntegrations, useMetaAccounts, useMetaCampaigns } from "@/hooks";
import AdAccountSwitcher from "../AdAccountSwitcher";
import CampaignsEmptyState from "./CampaignsEmptyState";
import MetaCampaignsTable from "./MetaCampaignsTable";

export default function CampaignsContent({ onSelectCampaign, selectedAccountId: selectedAccountIdProp, onSelectAccount }) {
  const { openPanel } = useWorkspace();
  const { integrations } = useIntegrations();
  const { accounts: metaAccounts, isLoading: accountsLoading } = useMetaAccounts();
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

  const handleRefresh = useCallback(async () => {
    setSyncing(true);
    try {
      await fetch("/api/campaigns/sync-meta", { method: "POST" });
      await mutateMeta();
      setLastSynced(new Date());
    } catch (err) {
      console.error("[sync-meta]", err);
    }
    setSyncing(false);
  }, [mutateMeta]);

  return (
    <div>
      {isConnected && (
        <div className="flex items-center justify-end">
          <div className="pb-1 flex items-center gap-2">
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
            {metaAccounts.length > 0 && (
              <AdAccountSwitcher
                accounts={metaAccounts}
                selectedAccountId={selectedAccountId}
                onSelect={setSelectedAccountId}
                isLoading={accountsLoading}
              />
            )}
          </div>
        </div>
      )}

      <div className="mt-6">
        <MetaCampaigns
          isConnected={isConnected}
          isLoading={metaLoading}
          error={metaError}
          campaigns={metaCampaigns}
          onSelect={onSelectCampaign}
          onConnect={() => openPanel("settings")}
        />
      </div>
    </div>
  );
}

function MetaCampaigns({ isConnected, isLoading, error, campaigns, onSelect, onConnect }) {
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
