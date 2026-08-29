"use client";

import { useState, useEffect, useMemo } from "react";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { SkeletonRows } from "@/components/ui";
import { useIntegrations, useMetaAccounts, useMetaCampaigns } from "@/hooks";
import { useCampaigns } from "@/hooks/campaign";
import AdAccountSwitcher from "../AdAccountSwitcher";
import CampaignsEmptyState from "./CampaignsEmptyState";
import MetaCampaignsTable from "./MetaCampaignsTable";

export default function CampaignsContent({ onSelectCampaign, selectedAccountId: selectedAccountIdProp, onSelectAccount }) {
  const { openPanel } = useWorkspace();
  const { integrations } = useIntegrations();
  const { accounts: metaAccounts, isLoading: accountsLoading } = useMetaAccounts();
  const [internalAccountId, setInternalAccountId] = useState(null);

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

  // No status filter: the shared read default (services/meta/statusFilters.js) covers
  // the live account — active, paused, in review, and pushed-but-not-live — and leaves
  // archived and deleted campaigns out. This list is what the user acts on, so it shows
  // what they can still act on.
  const { campaigns: metaCampaigns, isLoading: metaLoading, error: metaError, mutate: mutateMeta } = useMetaCampaigns({
    adAccountId: selectedAccountId,
    datePreset: "maximum",
  });

  // Meta's API can't tell a pushed-but-never-live campaign apart from a paused
  // one (both report PAUSED). Merge went_live_at from the campaigns table by
  // meta_campaign_id so the list can derive "In Meta drafts" vs "Paused".
  const { campaigns: dbCampaigns } = useCampaigns();
  const enrichedCampaigns = useMemo(() => {
    const byMetaId = new Map(
      (dbCampaigns || [])
        .filter((c) => c.meta_campaign_id)
        .map((c) => [String(c.meta_campaign_id), c.went_live_at || null]),
    );
    return (metaCampaigns || []).map((c) => ({ ...c, wentLiveAt: byMetaId.get(String(c.id)) || null }));
  }, [metaCampaigns, dbCampaigns]);

  // ⚠️ THE AD ACCOUNT SWITCHER USED TO LIVE HERE. It moved to the Campaigns
  // panel's title row, because it scopes the WHOLE panel (both tabs) rather than
  // this table — a control that sits above one tab but governs both reads as if
  // switching tabs would leave it behind. The account id still arrives as a
  // controlled prop; only the control moved.
  // ⚠️ THE REFRESH BUTTON USED TO LIVE HERE, and it sat on its own row above the
  // table — a second right-aligned control stacked directly under the panel's own
  // "+ Campaign" row, which read as two toolbars for one list. It moved up beside
  // "+ Campaign" (CampaignsPanel), where the other list-level action already is.
  // The sync itself is unchanged and still keyed to the same SWR entry, so either
  // caller revalidates the same data.
  return (
    <MetaCampaigns
      isConnected={isConnected}
      isLoading={metaLoading}
      error={metaError}
      campaigns={enrichedCampaigns}
      onSelect={onSelectCampaign}
      onConnect={() => openPanel("settings", { tab: "integrations" })}
    />
  );
}

function MetaCampaigns({ isConnected, isLoading, error, campaigns, onSelect, onConnect }) {
  if (!isConnected) {
    return <CampaignsEmptyState variant="metaNotConnected" action={{ label: "Connect Meta", onClick: onConnect }} />;
  }
  // Rows, not a spinner — the panel's title, account switcher, tabs and Refresh
  // are all up and only this table is waiting, so this is the one part that
  // stands in. Matches the Drafts tab beside it, which loads the same way.
  if (isLoading) {
    return <SkeletonRows rows={5} label="Loading campaigns" />;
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
