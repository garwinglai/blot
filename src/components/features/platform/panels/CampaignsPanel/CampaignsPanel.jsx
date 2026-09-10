"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ArrowLeftIcon, ArrowPathIcon, PlusIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { useMetaAccounts } from "@/hooks";
import { useCampaigns, useMetaCampaignSync } from "@/hooks/campaign";
import AdAccountSwitcher from "@/components/features/ads/AdCampaign/AdAccountSwitcher";
import CampaignsContent from "@/components/features/ads/AdCampaign/CampaignsPage/CampaignsContent";
import { useCreateManualDraft } from "@/components/features/ads/CampaignCreate/useCreateManualDraft";
import { useTutorialGate } from "@/components/features/tutorial/useTutorialGate";
import TutorialGateToast from "@/components/features/tutorial/TutorialGateToast";
import { SkeletonRows, Button } from "@/components/ui";
import PlanTabs from "../PlanTabs";
import DraftsList from "./DraftsList";
import BlotBuildingRow from "./BlotBuildingRow";
import { selectDrafts } from "./draftSelectors";

/**
 * ⚠️ THE DETAIL PAGE AND THE CREATE FLOW ARE LAZY, AND THE LIST IS WHY. These
 * were plain imports, so opening the campaigns LIST downloaded the whole detail
 * page — which statically reaches ReportTab → ReportChart → recharts, 101 KB
 * gzipped of charting library for a screen that draws no charts — plus the
 * entire create flow. Neither is on screen when the panel opens.
 *
 * Nobody waits for them either: the rail warms this panel on hover, so by the
 * time a row is clicked these are already fetching in the background.
 */
const CampaignDetailContent = dynamic(
  () => import("@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent"),
  { loading: () => <SkeletonRows rows={7} label="Loading campaign" className="px-3 pt-2" /> },
);
const CampaignCreateFlow = dynamic(() => import("@/components/features/ads/CampaignCreate"));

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
 * @param {"manual"} [create] — open the create flow on that method's first
 *   unanswered question. Chat's build-method card sends "manual" here so the
 *   owner lands on "what are you advertising?" and then the builder.
 */
export default function CampaignsPanel({ campaignId, tab, listTab, draftView = false, create = null }) {
  const { navigateToCampaign, openPanel, openTick } = useWorkspace();
  const { accounts, isLoading: accountsLoading } = useMetaAccounts();
  const { campaigns } = useCampaigns();
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  // Default to what is RUNNING, not what is half-written. Drafts opened first, so the
  // panel led with unfinished work every time — the live account is the thing an owner
  // came to look at. An explicit listTab (returning from a detail) still wins.
  const [activeTab, setActiveTab] = useState(listTab === "drafts" ? "drafts" : "meta");
  const [createOpen, setCreateOpen] = useState(false);
  const [createMethod, setCreateMethod] = useState(null);
  const { createDraft, busy: draftBusy, error: draftError } = useCreateManualDraft();
  /**
   * ⚠️ THE WALKTHROUGH OPENS THIS PANEL AND ASKS THE OWNER TO LOOK, NOT TO BUILD.
   * Its campaigns step is "open Campaigns and have a look" — so somebody two
   * minutes into their first session is standing in front of a New campaign
   * button with a chat that cannot answer a single question about it. Building
   * one here mid-tour also strands them: the builder hands off to chat, which is
   * locked until the tutorial ends.
   */
  const gate = useTutorialGate();
  const openCreate = (method) => {
    if (gate.block()) return;
    setCreateMethod(method);
    setCreateOpen(true);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored) setSelectedAccountId(stored);
  }, []);

  // Chat's "You build the campaign" button opens this panel with create="manual".
  // Keyed on openTick — the panel stays mounted, so without it the flow would
  // reopen every time the panel was shown again with the same panelData.
  const createTickRef = useRef(null);
  useEffect(() => {
    if (create !== "manual") return;
    if (createTickRef.current === openTick) return;
    createTickRef.current = openTick;
    setCreateMethod("manual");
    setCreateOpen(true);
  }, [create, openTick]);

  const handleSelectAccount = (id) => {
    setSelectedAccountId(id);
    if (typeof window !== "undefined" && id) window.localStorage.setItem(STORAGE_KEY, id);
  };

  // The unit every number in this panel is in. Meta bills each ad account in its
  // own currency, so a German account's spend is euros — reading it as dollars
  // was silently wrong on every table below. Falls back to the first connected
  // account (which is what the panel shows before a selection is restored) and
  // finally to USD.
  const activeCurrency = useMemo(() => {
    const selected = accounts.find((a) => a.id === selectedAccountId);
    return selected?.currency || accounts[0]?.currency || "USD";
  }, [accounts, selectedAccountId]);

  // Only the count is computed here — DraftsList owns the sorting and selection.
  // Both read one SWR key, so this is arithmetic, not a second request.
  const draftCount = useMemo(() => selectDrafts(campaigns).length, [campaigns]);
  // Shares CampaignsContent's SWR key, so this revalidates the table below.
  const { refresh, syncing, lastSynced } = useMetaCampaignSync(selectedAccountId);

  const showingDetail = Boolean(campaignId);
  const backToList = () => openPanel("campaigns", { listTab: activeTab });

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

  // Stop the turn Blot is in the middle of. `blot:chat-stop` is the seam the
  // chat's own Stop button uses, reachable from outside the chat column — see
  // useChatOrchestration. Both ways off the row go through here: closing the
  // only sign that Blot is working means stop, not hide.
  function stopBlotTurn() {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("blot:chat-stop"));
    }
    draftCountAtStart.current = null;
  }

  // "Stop Blot and build myself" on that row. Two things happen, in order: stop
  // the turn (it is planning a campaign nobody is going to use now), then open
  // the builder. The product picked on the way in is the answer to the picker's
  // only question, so it skips straight past it.
  async function handleBuildMyself() {
    if (draftBusy) return;
    stopBlotTurn();
    const waiting = awaitingBlot;
    if (!waiting?.productId) {
      openCreate("manual");
      return;
    }
    const created = await createDraft({ dbId: waiting.productId, title: waiting.productName });
    if (!created) return;
    // The wait is over — this campaign is being built by hand now.
    setAwaitingBlot(null);
    openPanel("campaigns", { campaignId: created.campaignId, draftView: true });
  }

  // List stays mounted so navigating back from a detail is instant (no
  // skeleton, no refetch, scroll/tab/filter preserved). Detail mounts only when
  // something is selected, keyed by id so switching mounts a fresh one —
  // sidesteps known stale state in CampaignDetailContent (busy / pushBlocked
  // flags, refreshedForRef cache).
  return (
    <CurrencyProvider currency={activeCurrency}>
    <div className="relative h-full">
      <div
        className="absolute inset-0 flex flex-col overflow-hidden p-3"
        style={{ display: showingDetail ? "none" : "flex" }}
        aria-hidden={showingDetail}
      >
        {/* min-h matches the panel's absolute X close (top-3 right-3, 28px) so
            the title sits on its line, and pr-10 keeps this row clear of it.

            ⚠️ THE ACCOUNT SWITCHER SITS NEXT TO THE TITLE, NOT ACROSS FROM IT.
            Pinned right, it was squeezed between the tab row's buttons and the
            X close, so a perfectly ordinary account name ("Blot Ads Manager")
            rendered as "Blot Ads Ma..." — the panel showed a truncated version
            of the one thing that says what every number below is scoped to.
            Left-aligned it reads as a continuation of the title and takes all
            the width the row is not using. */}
        <div className="flex items-center gap-3 mb-3 pl-1 pr-10 min-h-[28px]">
          <h2 className="shrink-0 text-lg font-semibold text-ink">Campaigns</h2>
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
          <div className="flex items-center gap-2">
            {/* Refresh sits to the LEFT of "+ Campaign" — both act on the list, so they
                share one row. It only means anything on the Meta tab; Drafts are local. */}
            {activeTab === "meta" && (
              <Button
                variant="outline"
                onClick={refresh}
                disabled={syncing}
                title={lastSynced ? `Last synced ${lastSynced.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Pull the latest from Meta"}
                className="shrink-0"
              >
                <ArrowPathIcon className={`w-4 h-4 shrink-0 ${syncing ? "animate-spin" : ""}`} />
                {syncing ? "Syncing..." : "Refresh"}
              </Button>
            )}
            <Button variant="primary" icon={PlusIcon} onClick={() => openCreate(null)} className="shrink-0">
              Campaign
            </Button>
          </div>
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
              onStop={() => {
                stopBlotTurn();
                setAwaitingBlot(null);
              }}
              onBuildMyself={handleBuildMyself}
              busy={draftBusy}
              error={draftError}
            />
          )}
          <DraftsList
            onOpenDraft={(id) => openPanel("campaigns", { campaignId: id, draftView: true })}
            onNewCampaign={() => openCreate(null)}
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
            {/* -ml-2.5 cancels the button's own left padding, so the label still
                starts on the pl-3 line while the hover box gets room to breathe. */}
            <Button
              variant="subtle"
              size="xs"
              icon={ArrowLeftIcon}
              onClick={backToList}
              className="-ml-2.5"
              aria-label="Back to all campaigns"
            >
              Campaigns
            </Button>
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
        initialMethod={createMethod}
        onCancel={() => setCreateOpen(false)}
        onDraftCreated={({ campaignId: id }) => {
          setCreateOpen(false);
          openPanel("campaigns", { campaignId: id, draftView: true });
        }}
        onBlotStarted={(product) => {
          setCreateOpen(false);
          setActiveTab("drafts");
          draftCountAtStart.current = null;
          // The product rides along so "Stop Blot and build myself" on the row
          // can seed a hand-built draft without asking for it a second time.
          setAwaitingBlot({
            productId: product?.dbId || null,
            productName: product?.title || null,
          });
        }}
      />

      <TutorialGateToast gate={gate} />
    </div>
    </CurrencyProvider>
  );
}
