"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { useMetaAccounts } from "@/hooks";
import { useCampaigns } from "@/hooks/campaign";
import AdAccountSwitcher from "@/components/features/ads/AdCampaign/AdAccountSwitcher";
import CampaignsContent from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsContent";
import CampaignDetailContent from "@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent";
import CampaignCreateFlow from "@/components/features/ads/CampaignCreate";
import PlanTabs from "../PlanTabs";
import DraftsList from "./DraftsList";
import BlotBuildingRow from "./BlotBuildingRow";
import { selectDrafts } from "./draftSelectors";

const STORAGE_KEY = "blot.campaigns.selectedAccountId";

/**
 * Campaigns — the one panel for every campaign, at every stage.
 *
 * ⚠️ IT USED TO BE TWO PANELS. "Ads" listed what was live on Meta and "Plans"
 * listed what Blot had drafted, side by side in the sidebar with no way to see
 * that they were the same campaigns at different ages. A campaign that got
 * pushed vanished from one list and appeared in the other, and nothing on
 * either surface said so.
 *
 * Now: one title, one ad account, two tabs. On Meta is what is running; Drafts
 * is what is still being decided. A push moves the row between them on its own,
 * because the split is derived from the campaign's own state.
 *
 * @param {string} [campaignId] — open this campaign's detail instead of the list
 * @param {string} [tab] — the CAMPAIGN DETAIL tab ("campaign" | "report"), not
 *   this panel's list tab. Deep links have carried this key for a long time.
 * @param {"meta"|"drafts"} [listTab] — which list tab to land on
 * @param {boolean} [draftView] — the id is a Blot draft, not a Meta campaign
 */
export default function CampaignsPanel({ campaignId, tab, listTab, draftView = false }) {
  const { navigateToCampaign, openPanel, openTick } = useWorkspace();
  const { accounts, isLoading: accountsLoading } = useMetaAccounts();
  const { campaigns } = useCampaigns();
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [activeTab, setActiveTab] = useState(listTab === "meta" ? "meta" : "drafts");
  const [createOpen, setCreateOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) setSelectedAccountId(stored);
  }, []);

  const handleSelectAccount = (id) => {
    setSelectedAccountId(id);
    if (typeof window !== "undefined" && id) window.localStorage.setItem(STORAGE_KEY, id);
  };

  // Only the count is computed here — DraftsList owns the sorting and selection.
  // Both read one SWR key, so this is arithmetic, not a second request.
  const draftCount = useMemo(() => selectDrafts(campaigns).length, [campaigns]);

  // Blot is planning one in chat and has not saved a draft yet. Cleared the
  // moment the count goes up, which is Blot's plan landing — the row is standing
  // in for a draft, so it stops the instant the real one exists.
  const [awaitingBlot, setAwaitingBlot] = useState(null);
  const draftCountAtStart = useRef(null);
  useEffect(() => {
    if (!awaitingBlot) return;
    if (draftCountAtStart.current == null) draftCountAtStart.current = draftCount;
    else if (draftCount > draftCountAtStart.current) {
      setAwaitingBlot(null);
      draftCountAtStart.current = null;
    }
  }, [awaitingBlot, draftCount]);

  const showingDetail = Boolean(campaignId);
  const backToList = () => openPanel("campaigns", { listTab: activeTab });

  // List stays mounted so navigating back from a detail is instant (no
  // skeleton, no refetch, scroll/tab/filter preserved). Detail mounts only when
  // something is selected, keyed by id so switching mounts a fresh one —
  // sidesteps known stale state in CampaignDetailContent (busy / pushBlocked
  // flags, refreshedForRef cache).
  return (
    <div className="relative h-full">
      <div
        className="absolute inset-0 flex flex-col overflow-hidden p-3"
        style={{ display: showingDetail ? "none" : "flex" }}
        aria-hidden={showingDetail}
      >
        {/* min-h matches the panel's absolute X close (top-3 right-3, 28px) so
            the title sits on its line, and pr-10 keeps the account switcher
            clear of it — it sits to the LEFT of the X, never under it. */}
        <div className="flex items-center justify-between gap-2 mb-3 pl-1 pr-10 min-h-[28px]">
          <h2 className="text-lg font-semibold text-ink">Campaigns</h2>
          <AdAccountSwitcher
            accounts={accounts}
            selectedAccountId={selectedAccountId}
            onSelect={handleSelectAccount}
            isLoading={accountsLoading}
            compact
          />
        </div>

        <div className="flex items-center justify-between gap-2 mb-3 pl-1">
          <PlanTabs
            activeTab={activeTab}
            onTabChange={setActiveTab}
            tabs={[
              { id: "meta", label: "On Meta" },
              { id: "drafts", label: "Drafts", count: draftCount },
            ]}
          />
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/90 transition-colors"
          >
            <PlusIcon className="w-4 h-4" />
            Campaign
          </button>
        </div>

        {/* Both tabs stay mounted — switching back must not refetch a Meta
            account's campaigns or lose a half-made selection in Drafts. */}
        <div className="flex-1 min-h-0 overflow-y-auto" hidden={activeTab !== "meta"}>
          <CampaignsContent
            onSelectCampaign={navigateToCampaign}
            selectedAccountId={selectedAccountId}
            onSelectAccount={handleSelectAccount}
          />
        </div>
        <div className="flex-1 min-h-0 flex flex-col" hidden={activeTab !== "drafts"}>
          {awaitingBlot && (
            <BlotBuildingRow
              productName={awaitingBlot.productName}
              onDismiss={() => setAwaitingBlot(null)}
            />
          )}
          <DraftsList
            onOpenDraft={(id) => openPanel("campaigns", { campaignId: id, draftView: true })}
            onNewCampaign={() => setCreateOpen(true)}
          />
        </div>
      </div>

      {showingDetail && (
        <div className="absolute inset-0 flex flex-col overflow-hidden pt-3">
          {/* The panel chrome row: the way out on the left, ContextPanel's close
              on the right. The close is absolutely positioned (top-3 right-3, a
              28px hit box), so this button is given the same 28px height and
              centred to sit on its line rather than 7px above it, and pr-9 keeps
              the label from ever running underneath it. */}
          <div className="shrink-0 mb-2 pl-3 pr-9">
            <button
              type="button"
              onClick={backToList}
              className="inline-flex h-7 items-center gap-1 text-[11px] text-slate/60 hover:text-ink transition-colors"
              aria-label="Back to all campaigns"
            >
              <ArrowLeftIcon className="w-3 h-3" />
              Campaigns
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            <CampaignDetailContent
              key={campaignId}
              campaignId={campaignId}
              initialTab={tab}
              navTick={openTick}
              planView={draftView}
            />
          </div>
        </div>
      )}

      <CampaignCreateFlow
        isOpen={createOpen}
        onCancel={() => setCreateOpen(false)}
        onDraftCreated={({ campaignId: id }) => {
          setCreateOpen(false);
          openPanel("campaigns", { campaignId: id, draftView: true });
        }}
        onBlotStarted={(product) => {
          setCreateOpen(false);
          setActiveTab("drafts");
          draftCountAtStart.current = null;
          setAwaitingBlot({ productName: product?.title || null });
        }}
      />
    </div>
  );
}
