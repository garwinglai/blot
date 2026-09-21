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
 * The detail page and the create flow are lazy so the list does not download
 * them. The detail page statically reaches ReportChart and recharts, and neither
 * is on screen when the panel opens.
 */
const CampaignDetailContent = dynamic(
  () => import("@/components/features/ads/AdCampaign/CampaignDetailPage/CampaignDetailContent"),
  { loading: () => <SkeletonRows rows={7} label="Loading campaign" className="px-3 pt-2" /> },
);
const CampaignCreateFlow = dynamic(() => import("@/components/features/ads/CampaignCreate"));

const STORAGE_KEY = "blot.campaigns.selectedAccountId";

/**
 * Where a campaign the owner just made opens: the Campaign step, the first thing
 * to fill in. (Opening an EXISTING draft from the list starts on its strategy —
 * see DraftsList — because by then there is reasoning to read first.)
 *
 * ⚠️ SAID OUT LOUD, NOT LEFT TO THE DEFAULT. Leaving a draft back to the list
 * leaves its `?step=` behind in the URL, and CampaignDetailContent seeds from
 * that URL when nothing is passed — so a new campaign opened right after looking
 * at another one's ads landed on an empty Ads pane. An explicit step beats the
 * leftover.
 */
const NEW_DRAFT_STEP = "plan";

/**
 * Campaigns — the one panel for every campaign, at every stage.
 *
 * One title, one ad account, two tabs. On Meta is what is running; Drafts
 * is what is still being decided. A push moves the row between them on its own,
 * because the split is derived from the campaign's own state.
 *
 * @param {string} [campaignId] — open this campaign's detail instead of the list
 * @param {string} [tab] — the CAMPAIGN DETAIL tab ("campaign" | "report"), not
 *   this panel's list tab. Existing deep links carry this key.
 * @param {"meta"|"drafts"} [listTab] — which list tab to land on
 * @param {boolean} [draftView] — the id is a Blot draft, not a Meta campaign
 * @param {string} [step] — the draft section to open on ("strategy", "plan", "adsets",
 *   "creative", "launch"). Read once when the draft opens, and it beats any `?step=` still
 *   in the URL from the last draft viewed.
 * @param {"manual"} [create] — open the create flow on that method's first
 *   unanswered question, so the owner lands on "what are you advertising?" and
 *   then the builder.
 */
export default function CampaignsPanel({ campaignId, tab, listTab, draftView = false, step, create = null }) {
  const { navigateToCampaign, openPanel, openTick, campaignBuilding, setCampaignBuilding } = useWorkspace();
  const { accounts, isLoading: accountsLoading } = useMetaAccounts();
  const { campaigns } = useCampaigns();
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  // Default to what is running, not what is half-written. An explicit listTab
  // (returning from a detail) still wins.
  const [activeTab, setActiveTab] = useState(listTab === "drafts" ? "drafts" : "meta");
  const [createOpen, setCreateOpen] = useState(false);
  const [createMethod, setCreateMethod] = useState(null);
  const { createDraft, busy: draftBusy, error: draftError } = useCreateManualDraft();
  // Creating is refused during the walkthrough: the builder hands off to chat,
  // which stays locked until the tutorial ends.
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

  // Opening this panel with create="manual" lands straight on the manual builder.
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
  // own currency, so a German account's spend is euros. Falls back to the first
  // connected account (what the panel shows before a selection is restored) and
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

  /**
   * The same row, raised by the chat rather than by the "+ Campaign" modal.
   *
   * ⚠️ READ FROM THE WORKSPACE, NOT FROM AN EVENT. This listened for a
   * `blot:campaign-building` window event, which the chat dispatched just before opening
   * this panel — so on the path the feature exists for (panel closed when the build
   * starts) this component mounted a tick too late and never heard it. State has no
   * ordering to get wrong: whenever this mounts, it reads what is true now.
   */
  const buildingFromChat = campaignBuilding ? { productName: campaignBuilding.productName || null, stage: "building" } : null;
  const awaiting = buildingFromChat || awaitingBlot;

  const draftCountAtStart = useRef(null);
  useEffect(() => {
    if (!awaitingBlot) return;
    if (draftCountAtStart.current == null) draftCountAtStart.current = draftCount;
    else if (draftCount > draftCountAtStart.current) {
      setAwaitingBlot(null);
      draftCountAtStart.current = null;
    }
  }, [awaitingBlot, draftCount]);

  // The chat's row belongs to the chat: it goes up when the build turn starts and comes
  // down when that turn ends, however it ends. Counting drafts cannot tell the difference
  // between the build landing and a draft arriving from somewhere else.
  useEffect(() => {
    if (campaignBuilding) setActiveTab("drafts");
  }, [campaignBuilding]);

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
    openPanel("campaigns", { campaignId: created.campaignId, draftView: true, step: NEW_DRAFT_STEP });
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
            The account switcher sits next to the title so it gets the row's
            spare width and account names do not truncate. */}
        <div className="flex items-center gap-3 mb-3 pl-1 pr-10 min-h-[28px]">
          <h2 className="shrink-0 text-lg font-semibold text-ink">Campaigns</h2>
          <AdAccountSwitcher
            accounts={accounts}
            selectedAccountId={selectedAccountId}
            onSelect={handleSelectAccount}
            isLoading={accountsLoading}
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
          {awaiting && (
            <BlotBuildingRow
              productName={awaiting.productName}
              stage={awaiting.stage}
              onStop={() => {
                stopBlotTurn();
                setAwaitingBlot(null);
                setCampaignBuilding(null);
              }}
              onBuildMyself={handleBuildMyself}
              busy={draftBusy}
              error={draftError}
            />
          )}
          <DraftsList
            onOpenDraft={(id, draftStep) => openPanel("campaigns", { campaignId: id, draftView: true, step: draftStep })}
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
              initialStep={step}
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
          openPanel("campaigns", { campaignId: id, draftView: true, step: NEW_DRAFT_STEP });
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
