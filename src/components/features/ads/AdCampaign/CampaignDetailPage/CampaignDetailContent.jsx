"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import useCampaignTrail from "./useCampaignTrail";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { useCampaignMetaNumbers, useCampaignHealth, useProducts } from "@/hooks";
import { useCampaign, useCampaignPlan, useCampaignAnalysis } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData } from "@/hooks/plan";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { PHASE_STATE_KEY, PHASE_STATUSES, getPhaseState } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { resolveListFromPlan } from "@/lib/audiences/resolveListFromPlan";
import { getIndustryByLabel, resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";
import CampaignHeader from "./CampaignHeader";
import { metaStage } from "./CampaignHeader/metaStage";
import PlanLinkFooter from "./PlanLinkFooter";
import { statusToastFor } from "./shared";
import { DrawerBoundary } from "./SettingsKit";
import CampaignTabs from "./CampaignTabs";
import { HeaderActionSlotProvider } from "./headerActionSlot";
import ReportTab from "./ReportTab";
import ReportControls from "./ReportTab/ReportControls";
import { useCampaignReport } from "./ReportTab/useCampaignReport";
import CampaignTabView from "./CampaignTabView";
import SetupTab from "./SetupTab";
import PlanTab from "./PlanTab";
import CreativesTab, { useCreativesReadiness } from "./CreativesTab";
import PlanAdSetsTab from "./PlanAdSetsTab";
import DraftBuilder from "./DraftBuilder";
import { AutoAgentChip } from "./AutoAgent";
import GeneratingStatus from "./GeneratingStatus";
import { adsInBuild } from "./generatingEta";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { getAdSetCoverage } from "@/lib/ads/plan/adSetReadiness";
import { buildCompleteness } from "@/lib/ads/plan/completeness";
import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import LaunchReviewView from "./LaunchReviewView";
import LaunchProgressModal from "./LaunchProgressModal";
import { INITIAL_STAGES, applyStage, successStages, consumeLaunchStream } from "./LaunchProgressModal/launchSteps";
import LinkProductModal from "./LinkProductModal";
import MovesDrawer from "./MovesDrawer";
import { deriveMoves } from "./ReportTab/reportMoveData";
import PageChangedModal from "./ReportTab/PageChangedModal";
import { pageReadToConfirm } from "@/lib/ads/report/pageReadToConfirm";
import { Modal, Button, Toast, SkeletonBar, SkeletonRows } from "@/components/ui";
import { resolveCampaignFetchTarget } from "@/lib/ads/business/resolveCampaignFetchTarget";
import { summarizeAdReview } from "@/lib/ads/adReviewStatus";
import { gateCreditsOrSignal } from "@/lib/billing/preflightClient";
import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";
import { getUserTimeZone } from "@/lib/utils/timezone";

const VALID_TABS = ["campaign", "report", "setup"];
const VALID_VIEWS = ["campaign", "adsets", "ads", "assets"];
// `strategy` is kept in VALID_STEPS so a bookmarked or chat-linked ?step=strategy still
// resolves to a real draft view (useBuilderNode lands it on the campaign) rather than
// falling through. The pane it named is gone — see BuilderNavTree.
const VALID_STEPS = ["strategy", "plan", "adsets", "creative", "launch"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Every draft section is always reachable and the plan stays editable until
// push. The two confirm points (build the ads, launch to Meta) live in the footer.
function defaultViewedStep() {
  return "plan";
}

function normalizeBlocker(blocker, fallbackBlocked) {
  if (blocker && typeof blocker === "object") {
    return {
      type: blocker.type || null,
      title: blocker.title || "Push was blocked",
      reason: blocker.reason || null,
      steps: Array.isArray(blocker.steps) ? blocker.steps : [],
    };
  }
  const text =
    typeof blocker === "string" ? blocker
    : typeof fallbackBlocked === "string" ? fallbackBlocked
    : "Push was blocked. Check the campaign panel for details.";
  return { title: text, reason: null, steps: [] };
}

export default function CampaignDetailContent({ campaignId, initialTab, initialStep, navTick, planView = false }) {
  const searchParams = useSearchParams();
  const { navigateToCampaign, setChatScopeCampaignName, openPanel } = useWorkspace();

  const [activeTab, setActiveTab] = useState(() => {
    // initialTab (from the opening panelData, e.g. the chat "View report" card)
    // wins over the URL so we land on the requested tab immediately.
    if (VALID_TABS.includes(initialTab)) return initialTab;
    const t = searchParams?.get("tab");
    return VALID_TABS.includes(t) ? t : "report";
  });
  const [activeView, setActiveView] = useState(() => {
    const v = searchParams?.get("view");
    return VALID_VIEWS.includes(v) ? v : "campaign";
  });
  const [viewedStep, setViewedStep] = useState(() => {
    // ⚠️ initialStep beats the URL. Going back to the list leaves the last draft's
    // `?step=` in place, so a draft opened next would otherwise start wherever the
    // previous one was left rather than where the click that opened it meant.
    if (VALID_STEPS.includes(initialStep)) return initialStep;
    const s = searchParams?.get("step");
    return VALID_STEPS.includes(s) ? s : null;
  });
  const [datePreset, setDatePreset] = useState("maximum");
  const [scrolled, setScrolled] = useState(false);
  const rootRef = useRef(null);
  const scrollRef = useRef(null);

  // Resolve UUID → meta_campaign_id for live Meta fetches. See
  // resolveCampaignFetchTarget for the gate logic. Single-row fetch, so the
  // panel never waits on the full campaigns list.
  const isUuid = typeof campaignId === "string" && UUID_RE.test(campaignId);
  const { campaign: dbRecord, isLoading: dbLoading, isValidating: dbValidating, mutate: mutateCampaign } = useCampaign(campaignId);

  const { metaIdForFetch, isDraft } = useMemo(
    () => resolveCampaignFetchTarget(campaignId, dbRecord),
    [campaignId, dbRecord],
  );

  // The Plan panel (planView) keeps showing the brief even after launch — the
  // live campaign lives in the Campaigns panel, reached via "View Campaign".
  // So we render the brief whenever planView is set, regardless of whether the
  // campaign now has a Meta id, and skip the Meta fetch (the brief reads
  // plan_data + the DB row, not live Meta insights).
  const showBrief = planView || isDraft;

  /**
   * The back/forward trail, inside the campaign. Moving between Campaign, Ad
   * sets, Ads, Launch review, Report and Setup is a step like any other, so the
   * dock walks it instead of jumping straight out of the campaign.
   *
   * ⚠️ USE THE CHOOSERS, NOT THE RAW SETTERS, for anything the owner clicks.
   * setActiveTab / setActiveView / setViewedStep still exist for the two moves
   * that must NOT stack: a replay (the hook owns it) and an open from outside
   * this panel, where openPanel already recorded the step — those call `land`.
   */
  const { chooseTab, chooseView, chooseStep, land: landCampaignPlace } = useCampaignTrail({
    campaignId,
    activeTab,
    activeView,
    viewedStep,
    showBrief,
    // The tab an open from outside asked for (the chat's "View report" card),
    // already validated. null when this open named none, or on a draft, whose
    // brief has no tabs.
    requestedTab: !isDraft && VALID_TABS.includes(initialTab) ? initialTab : null,
    navTick,
    setActiveTab,
    setActiveView,
    setViewedStep,
  });
  const fetchMetaId = showBrief ? null : metaIdForFetch;

  // ⚠️ The ONE place this page asks Meta for numbers. Campaign, ad sets and ads
  // come back together so the tabs (which read with `follow`) always add up.
  const metaNumbers = useCampaignMetaNumbers(fetchMetaId, {
    datePreset,
    pollMs: (ads) => {
      const pending = summarizeAdReview(ads);
      return pending && pending.inReview > 0 ? 120_000 : 0;
    },
  });
  const { campaign: metaCampaign, accountStatus, isLoading: metaLoading, error: metaError, mutate: mutateMetaCampaign } = metaNumbers.campaign;
  const liveAds = metaNumbers.ads.ads;
  const { health, diagnoses, actions, dismissed, ledger, ledgerDismissed, completed, ledgerCompleted, analysisHistory, mutate: refreshHealth } = useCampaignHealth(fetchMetaId);

  // Meta review, live, for the header chip.
  //
  // ⚠️ The count comes from the ads. Meta has no campaign-level review status: a
  // campaign mid-review reads ACTIVE with an ad PENDING_REVIEW underneath.
  //
  // Polls only while an ad is pending, because review clears on Meta's schedule.
  // The poll refreshes every level together (useCampaignMetaNumbers), so the ads
  // never run ahead of the ad set and campaign totals.
  const adReview = useMemo(() => summarizeAdReview(liveAds), [liveAds]);
  // Meta's own delivery word (Preparing / Learning / Learning limited) for the
  // header, from the same ad sets the Ad Sets tab shows.
  const liveAdSets = metaNumbers.adsets.adsets;
  const stage = useMemo(
    () => metaStage(liveAdSets, dbRecord?.went_live_at || metaCampaign?.startTime || metaCampaign?.createdTime),
    [liveAdSets, dbRecord?.went_live_at, metaCampaign?.startTime, metaCampaign?.createdTime]
  );

  // Report controls (window filter + Reanalyze) live in the tabs row; the body is
  // ReportTab. The hook owns the state and only acts while the Report tab shows.
  const reportActive = activeTab === "report" && !isDraft;
  const report = useCampaignReport({
    campaignId: metaIdForFetch,
    health,
    onRefresh: refreshHealth,
    enabled: reportActive,
  });
  /**
   * True from the click until the run is actually running.
   *
   * ⚠️ Two gate round trips happen before `report.running` goes true. Without
   * this the button looks untouched and a second click starts a second analysis.
   * Shared with the post-link confirm modal below. The report and the moves drawer
   * both switch to their loading state on it, so the click is answered at once.
   */
  const [startingReanalyze, setStartingReanalyze] = useState(false);
  // Asked before Reanalyze when a recent landing-page read would be reused (PageChangedModal).
  const [pageConfirm, setPageConfirm] = useState(null);
  // The moves drawer rides under every tab, so the split between moves and the read's alerts
  // is made here, once, for both of them.
  const reportStreaming = !!(report.running && report.stream) || startingReanalyze;
  const moveData = deriveMoves({ streaming: reportStreaming, diagnoses, actions, dismissed, ledger, ledgerDismissed, completed, ledgerCompleted });
  function handlePlatformCta(cta) {
    if (cta?.type === "link_product") setLinkProductOpen(true);
    // A tech fix (a pixel recording the wrong thing) is not a button we can press for
    // the owner — it lives in THEIR Events Manager. So hand them to Blot with the
    // question already typed. useChatOrchestration listens for `blot:chat-prefill`.
    if (cta?.type === "ask_blot" && cta.prompt) {
      window.dispatchEvent(new CustomEvent("blot:chat-prefill", { detail: { text: cta.prompt } }));
    }
  }

  // When a chat tool (record_analysis_outcome) saves a ledger outcome, it fires a
  // blot:campaign-health-dirty event over the live stream. Refetch health right then so the
  // card greens out mid-reply instead of 5-10s later, and hold a `healthRefreshing` flag so
  // the Reanalyze button + moves column show "updating" and Reanalyze can't fire mid-write.
  const [healthRefreshing, setHealthRefreshing] = useState(false);
  // When a save changes the read, Blot tells the owner to hit Reanalyze — pulse the button so
  // that cue lands. Set from the same dirty event (suggests_reanalysis), cleared once they click
  // it or a run starts, so it never pulses forever.
  const [reanalyzeNudge, setReanalyzeNudge] = useState(false);
  // Which past analysis the report's READ column shows. null = the latest (default). The moves
  // column always stays on the live worklist — only the read follows this selection.
  const [selectedAnalysisId, setSelectedAnalysisId] = useState(null);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    function onDirty(e) {
      if (e?.detail?.suggests_reanalysis) setReanalyzeNudge(true);
      setHealthRefreshing(true);
      Promise.resolve(refreshHealth?.()).finally(() => setHealthRefreshing(false));
    }
    window.addEventListener("blot:campaign-health-dirty", onDirty);
    return () => window.removeEventListener("blot:campaign-health-dirty", onDirty);
  }, [refreshHealth]);
  // Stop pulsing the moment a run kicks off — the owner acted on the cue.
  useEffect(() => {
    if (report.running) setReanalyzeNudge(false);
  }, [report.running]);
  const startReanalyze = useCallback(async ({ refreshPages = false } = {}) => {
    if (startingReanalyze || report.running) return;
    // Set before the first await, so the button AND the report change on the click frame: the
    // report shows its loading checklist from here (ReportTab `starting`), back at the top.
    setStartingReanalyze(true);
    scrollRef.current?.scrollTo?.({ top: 0 });
    // Cleared here too — the cue has been acted on, whatever the gates decide.
    setReanalyzeNudge(false);
    setSelectedAnalysisId(null); // a new run always shows the fresh read, not a history view
    try {
      // Free plan gets 1 analysis run — check that first (subscribe prompt), then credits
      // (add-credits modal). Sequential on purpose: run in parallel, a free user who is ALSO out of
      // credits fails both and gets two modals stacked on each other.
      if (!(await gateCreditsOrSignal())) return;
      await report.runReport?.({ refreshPages });
    } finally {
      setStartingReanalyze(false);
    }
  }, [report, startingReanalyze]);
  // A recent page read would stand in for a fresh one, so ask first whether the site changed.
  const handleReanalyze = useCallback(() => {
    if (startingReanalyze || report.running) return;
    const ask = pageReadToConfirm(health?.signals?.break_even?.landing_pages);
    if (ask) setPageConfirm(ask);
    else startReanalyze();
  }, [health, report.running, startingReanalyze, startReanalyze]);

  // Resolve the read the report renders. The lightweight history list gives the picked run's id +
  // timestamp; its full read (headline/body/charts) is fetched on demand — only when browsing a
  // past run, never for the latest (that's already in `health`). A fresh analysis (new computed_at)
  // clears the selection so the report snaps back to the latest read.
  const latestAnalysisId = analysisHistory?.[0]?.id || null;
  const viewingHistory = !!selectedAnalysisId && selectedAnalysisId !== latestAnalysisId;
  const { analysis: historicalAnalysis, isLoading: historicalLoading } = useCampaignAnalysis(viewingHistory ? selectedAnalysisId : null);
  const readHealth = viewingHistory ? historicalAnalysis : health;
  const selectedAnalysisAt = viewingHistory ? analysisHistory.find((h) => h.id === selectedAnalysisId)?.computed_at || null : null;
  useEffect(() => { setSelectedAnalysisId(null); }, [health?.computed_at]);

  const campaign = showBrief ? dbRecord : metaCampaign;
  // Loading: drafts wait on the DB row. Pushed-via-UUID waits on both the DB
  // lookup (to resolve the Meta ID) and the Meta fetch. Pushed-via-Meta-ID just
  // waits on Meta.
  // Revalidating counts as loading only when there is no record yet. Otherwise
  // every SWR background refetch (e.g. window focus) would flash the skeleton.
  const dbBusy = dbLoading || (dbValidating && !dbRecord);
  const isLoading = showBrief
    ? dbBusy
    : (isUuid ? dbBusy || metaLoading : metaLoading);
  const error = showBrief ? null : metaError;

  // Backfill the chat-scope chip with this campaign's real name. Every open path lands here (table
  // click, chat card, deep link, notification, synthetic), so this is the one place that reliably has
  // the name even for campaigns not in the campaigns list. The setter is a no-op unless the chip is
  // still scoped to this exact campaign, so it never clobbers a scope the user has moved off.
  useEffect(() => {
    if (campaign?.name) setChatScopeCampaignName(campaignId, campaign.name);
  }, [campaignId, campaign?.name, setChatScopeCampaignName]);

  const { plan, isLoading: isPlanLoading, mutate: mutatePlan } = useCampaignPlan(campaign?.id);
  // Pre-launch hard gates. Disables the footer launch button when the Meta
  // account, page, or funding source is not ready. Runs for any non-pushed plan.
  const launchChecksPlanId =
    plan?.id && plan?.status && plan.status !== "pushed" ? plan.id : null;
  // Versioned on the plan's updated_at so an edit can't be answered from cache.
  const { allHardGatesPassed, isLoading: launchChecksLoading } =
    useLaunchChecks(launchChecksPlanId, plan?.updated_at || null);
  const hardGateBlocked = !!launchChecksPlanId && allHardGatesPassed === false;
  const { brandKit } = useBrandKit();

  // Disable "Launch to Meta" while a chat approval-card edit is applying to THIS
  // plan. The card (a sibling React tree) fires plan-apply-start on Apply and
  // plan-apply-done when it settles; both carry the planId so another plan's edit
  // never gates this one. A safety timeout clears a stuck flag so a dropped "done"
  // can't disable launch forever.
  const applyPlanId = plan?.id || null;
  useEffect(() => {
    if (typeof window === "undefined" || !applyPlanId) return undefined;
    let safety;
    function onStart(e) {
      if (e?.detail?.planId !== applyPlanId) return;
      setApplyingPlanEdit(true);
      clearTimeout(safety);
      safety = setTimeout(() => setApplyingPlanEdit(false), 45_000);
    }
    function onDone(e) {
      if (e?.detail?.planId !== applyPlanId) return;
      clearTimeout(safety);
      setApplyingPlanEdit(false);
    }
    window.addEventListener("blot:plan-apply-start", onStart);
    window.addEventListener("blot:plan-apply-done", onDone);
    return () => {
      clearTimeout(safety);
      window.removeEventListener("blot:plan-apply-start", onStart);
      window.removeEventListener("blot:plan-apply-done", onDone);
    };
  }, [applyPlanId]);
  const { products } = useProducts();

  // The product this campaign sells, resolved from the DB row's product_id. Drives
  // the header product chip and is what lets the analyzer judge real profit. Read
  // off dbRecord (the Meta-derived `campaign` object has no product_id).
  const [linkProductOpen, setLinkProductOpen] = useState(false);
  // After linking a product we ask before re-running the analysis (the product
  // context changes the profit verdict, but the user may not want to spend a
  // run right now). Holds the just-linked product so the confirm copy can name it.
  const [reanalyzeAfterLink, setReanalyzeAfterLink] = useState(null);
  const linkedProduct = useMemo(() => {
    const pid = dbRecord?.product_id;
    if (!pid) return null;
    return products.find((p) => p.dbId === pid) || null;
  }, [dbRecord?.product_id, products]);

  const dashboard = usePlanDashboardData(plan?.plan_data || null, brandKit);
  // Fall back to the imported product's image when the plan's product has none.
  // Match by product id, otherwise use the first imported product's first image.
  const headerVm = useMemo(() => {
    const v4 = dashboard?.v4;
    if (!v4?.product) return v4 || null;
    if (v4.product.imageUrl) return v4;
    const matched = products.find((p) => p.id === v4.product.productId);
    const fallbackUrl =
      matched?.images?.[0]?.url || products[0]?.images?.[0]?.url || null;
    if (!fallbackUrl) return v4;
    return { ...v4, product: { ...v4.product, imageUrl: fallbackUrl } };
  }, [dashboard, products]);

  const [busy, setBusy] = useState(false);
  // DOM node for the header action slot. The active plan tab (Ad sets / Ads)
  // portals its "Add …" button into this node so it renders in the page-title
  // row. State (not a ref) so consumers re-render once the slot mounts.
  const [headerActionEl, setHeaderActionEl] = useState(null);
  // Build-the-ads has its own loading flag (separate from `busy`, which push
  // also uses). It stays true from the click until the creative phase is
  // observed started — so the button can't be re-fired in the gap between the
  // start request returning and the cohort/chat actually spinning up.
  const [startingCreatives, setStartingCreatives] = useState(false);
  // A chat approval-card edit is applying to THIS plan right now. Fired by the
  // PlanEditApprovalCard (a sibling tree) via window events so the launch button
  // disables the instant Apply is clicked and can't push a half-updated plan.
  const [applyingPlanEdit, setApplyingPlanEdit] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [pushBlocked, setPushBlocked] = useState(null);
  const [pushWarning, setPushWarning] = useState(null);
  const [pushSuccess, setPushSuccess] = useState(null);
  const [complianceAck, setComplianceAck] = useState(false);
  // Launch progress modal: walks the user through what Meta is doing while the
  // push runs, then shows the Ads Manager link on success. Phase is one of
  // "running" | "confirm" | "success" | "error".
  //
  // ⚠️ THERE IS NO CANCEL, DELIBERATELY. A launch in flight cannot be stopped
  // safely from the client: the plan is claimed as `pushing` before the push
  // starts and released in the stream's catch, which runs AFTER the browser has
  // disconnected — the runtime can kill the handler right there and strand the
  // plan in `pushing`, so every retry 409s. Cancelling was built and removed on
  // 2026-09-21 for exactly that. The push always finishes; everything lands
  // PAUSED, and an unwanted campaign is deleted afterwards.
  const [launchModalOpen, setLaunchModalOpen] = useState(false);
  const [launchPhase, setLaunchPhase] = useState("running");
  const [launchError, setLaunchError] = useState(null);
  const [launchStages, setLaunchStages] = useState(INITIAL_STAGES);
  // Go-live: the success modal lets the user flip the paused campaign tree to
  // ACTIVE on Meta. "idle" | "busy" | "done" | "error".
  const [goLiveStatus, setGoLiveStatus] = useState("idle");
  const [goLiveError, setGoLiveError] = useState(null);
  // The transient confirmation for a start/stop. Says what Meta is doing now,
  // not what we asked it to do — see statusToastFor.
  const [statusToast, setStatusToast] = useState(null);

  // Creatives readiness: every cohort row must reach "complete" before launch.
  // Read from creative_cohort_drafts, since generated_ads are only written at push.
  // Loads for any brief surface (including a launched plan in the Plan panel) so
  // the Creatives step stays accurate after launch.
  const { draft: readinessCohort, isLoading: readinessCohortLoading, refresh: refreshReadinessCohort } = useCohortDraft(
    showBrief && plan?.id ? plan.id : null,
  );
  // The creative phase has begun once the start route has written phase_state
  // onto the cohort draft (server-side, before the request returns). Persisted,
  // so it survives refresh, unlike cohortEmpty, which stays true until Blot
  // fills the first box.
  const creativePhaseStarted = !!readinessCohort?.locked_state?.[PHASE_STATE_KEY];
  // The batch is actively building. Drives the floating "Generating creatives…"
  // card above the footer — one card for the whole brief, so it reads the same
  // on Campaign / Ad sets / Ads / Review instead of each page carrying its own.
  const generatingCreatives =
    getPhaseState(readinessCohort?.locked_state).status === PHASE_STATUSES.GENERATING;
  // The ads this build is for, when it is only some (an idea picked for one added ad).
  const generatingOnly = getPhaseState(readinessCohort?.locked_state).generation_only_ad_indexes;
  // Stop button on that card. The build runs detached from any request, so this
  // writes a flag the orchestrator reads between ads rather than killing it: the
  // ad mid-render still lands, everything unstarted is skipped. Also the way out
  // of a build whose instance died — the draft would otherwise sit on
  // `generating` with editing locked and nothing left to finish it.
  const handleCancelGeneration = useCallback(async () => {
    if (!plan?.id) return;
    try {
      await fetch(`/api/cohort-drafts/${plan.id}/cancel-generation`, { method: "POST" });
    } finally {
      // Refresh either way. On a failed request the draft is unchanged and the
      // card stays up, which is the honest outcome — nothing was stopped.
      await refreshReadinessCohort?.();
      // The build posts a "Stopped" line when it notices. useCohortDraft only
      // announces generating → ready_for_edit, so a cancel with nothing built
      // (which lands on `discussing`) needs this to reach the chat panel.
      window.dispatchEvent(new CustomEvent("blot:generation-complete"));
    }
  }, [plan?.id, refreshReadinessCohort]);
  const {
    ready: creativesReady,
    missing: missingAdSets,
    complete_count: creativesCompleteCount,
    total: creativesTotal,
  } = useCreativesReadiness({
    cohortCreatives: readinessCohort?.creatives || [],
  });

  // viewedStep drives which section the panel renders. It is pure navigation,
  // not a status-gated lock.
  const resolvedStep = viewedStep || defaultViewedStep();

  /**
   * What this draft is still short of, at every level.
   *
   * ⚠️ Always read completeness from lib/ads/plan/completeness. The builder's nav
   * tree and the chat prompt use the same answer, so a local re-derivation would
   * let the footer disagree with the page.
   */
  const completeness = useMemo(
    () => buildCompleteness({
      planData: plan?.plan_data,
      creatives: readinessCohort?.creatives || [],
    }),
    [plan?.plan_data, readinessCohort?.creatives],
  );
  const planComplete = completeness.campaign.missing.length === 0 && !!plan?.plan_data;
  const adSetsReady =
    !!plan?.plan_data
    && completeness.adSets.length > 0
    // "Has an ad" is the coverage gate below, not a reason the SET is
    // incomplete — keep the two separate so the footer's Ad sets dot still
    // means "the ad set's own settings are filled in".
    && completeness.adSets.every((a) => a.missing.every((m) => m.key === "ads"));
  // Every ad set must carry at least one complete ad before launch. Only
  // enforced with more than one ad set, since a single set is already covered by
  // the "Creatives ready" gate.
  const adSetCoverage = getAdSetCoverage(plan?.plan_data, readinessCohort?.creatives || []);
  const adSetsCovered = getAdSets(plan?.plan_data).length <= 1 || adSetCoverage.allCovered;

  // Pre-launch audience check runs for any draft with a plan. The list cache is
  // SWR-shared.
  const wantsAudienceCheck = isDraft && !!plan;
  const { lists: customerLists, refresh: refreshCustomerLists } =
    useCustomerLists(wantsAudienceCheck);
  const planAudience = useMemo(
    () => (wantsAudienceCheck
      ? resolveListFromPlan(plan?.plan_data || null, customerLists)
      : null),
    [wantsAudienceCheck, plan?.plan_data, customerLists],
  );

  const complianceRequired = useMemo(() => {
    const industryLabel = brandKit?.business?.industry || null;
    const industry = getIndustryByLabel(industryLabel);
    const categories = resolveMetaSpecialCategories(industryLabel, plan?.plan_data?.sub_niche || null);
    const hasRestricted = (industry?.restrictedFlags?.length || 0) > 0;
    return !industry || categories.length > 0 || hasRestricted;
  }, [brandKit?.business?.industry, plan?.plan_data?.sub_niche]);

  const complianceBlocksPush = complianceRequired && !complianceAck;

  // Start the creative phase (the "build the ads" confirm point). The plan stays
  // draft. Initializes phase_state on the cohort draft via the creative-phase
  // start route (deterministic asset reconciliation so Blot's first reply cites
  // real numbers), then dispatches the directive to chat. Idempotent: calling it
  // again on an existing cohort just re-opens the discussion.
  async function handleStartCreatives({ navigate = true } = {}) {
    if (!plan?.id || startingCreatives) return;
    // Building ads fires an LLM turn, so gate on credits first.
    if (!(await gateCreditsOrSignal())) return;
    setActionError(null);
    // ⚠️ Cleared by the effect below once phase_state is observed, not here.
    // Clearing it right after dispatch lets "Build the ads" fire twice.
    setStartingCreatives(true);
    try {
      // The auto-start path passes navigate=false so it never moves the user's view.
      if (navigate) chooseStep("creative");
      if (typeof window === "undefined") return;
      let directive = "Let's build the ads.";
      try {
        const startRes = await fetch("/api/blot/creative-phase/start", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan_id: plan.id }),
        });
        const startData = await startRes.json().catch(() => ({}));
        if (startData?.directive) directive = startData.directive;
      } catch (e) {
        console.warn("[creativePhase:client] start fetch threw, falling back", e?.message);
      }
      window.dispatchEvent(
        new CustomEvent("blot:auto-send", { detail: { text: directive } }),
      );
      // Pull the freshly-written phase_state so the footer flips to the disabled
      // "Review" step right away instead of waiting on the next poll tick.
      refreshReadinessCohort?.();
    } catch (err) {
      setActionError(err?.message || "Failed to start building creatives.");
      setStartingCreatives(false);
    }
  }

  // Clear the build-the-ads loading flag once the creative phase is observed
  // started (phase_state written + chat dispatched) — this is the handoff into
  // the disabled "Review" step. A 15s fallback guards against the cohort
  // refresh never surfacing phase_state (so the button can't stay stuck).
  useEffect(() => {
    if (!startingCreatives) return undefined;
    if (creativePhaseStarted) {
      setStartingCreatives(false);
      return undefined;
    }
    const t = setTimeout(() => setStartingCreatives(false), 15_000);
    return () => clearTimeout(t);
  }, [startingCreatives, creativePhaseStarted]);

  // Advance to the Review step, the launch-readiness checklist (pixel, Meta
  // account, funding).
  function handleReview() {
    chooseStep("launch");
  }

  // ⚠️ `confirmed` is the user's explicit "Launch anyway" from inside the modal,
  // and tells the server to skip the soft-warn gate. Only the modal's confirm
  // button passes true. The footer always passes false, so every footer launch
  // re-runs the checks and re-shows any warning.
  async function handlePush({ confirmed = false } = {}) {
    if (!plan?.id) return;
    // Free-plan gate on click, before the modal opens. The server push gate is
    // the backstop.
    setActionError(null);
    setPushBlocked(null);
    // Unmet hard gates or special-category ack route to the Review step, where
    // each gate has its own fix. The footer already disables Launch in these
    // states. This covers any other path that reaches push.
    if (hardGateBlocked || complianceBlocksPush) {
      handleReview();
      return;
    }
    // Open the modal in its running state. The fast gates (auth, checks,
    // warnings) come back as JSON; the real Meta push streams SSE so the
    // checklist tracks actual server progress.
    setLaunchError(null);
    setLaunchStages(INITIAL_STAGES);
    setLaunchPhase("running");
    setGoLiveStatus("idle");
    setGoLiveError(null);
    setLaunchModalOpen(true);
    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${plan.id}/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
        // The zone dates the ads' names on the owner's calendar, not the server's.
        body: JSON.stringify({ confirmed, timeZone: getUserTimeZone() }),
      });
      const contentType = res.headers.get("content-type") || "";

      if (contentType.includes("text/event-stream") && res.body) {
        // Real per-stage progress. consumeLaunchStream drives the checklist
        // live and returns the terminal result/error.
        const { result, stages, error } = await consumeLaunchStream(
          res.body,
          (evt) => setLaunchStages((prev) => applyStage(prev, evt)),
        );
        if (error) throw new Error(error);
        if (!result?.success) throw new Error("Launch ended without a result. Check Meta Ads Manager before retrying.");
        finishLaunchSuccess(result, stages);
        return;
      }

      // JSON path — one of the fast gates fired before we reached Meta.
      const data = await res.json().catch(() => ({}));
      if (data?.blocked) {
        // Hard blocker the server caught (raced past the Review gates). Keep the
        // modal open in its "blocked" state — plain reason + a route back to the
        // gates, where the one-click fix lives — instead of vanishing silently.
        setPushBlocked(normalizeBlocker(data.blockers?.[0], data.blocked));
        setPushWarning(null);
        setLaunchPhase("blocked");
      } else if (data?.requires_confirm) {
        // Soft warning — flip the modal to its confirm state. "Launch anyway"
        // re-runs handlePush with confirmed=true (pushWarning is now set).
        setPushWarning(normalizeBlocker(data.warnings?.[0]));
        setLaunchPhase("confirm");
      } else if (!res.ok) {
        throw new Error(data?.error || `Failed to push to Meta (${res.status}).`);
      } else if (data?.success) {
        // Defensive: server fell back to a non-stream success payload.
        finishLaunchSuccess(data, launchStages);
      } else {
        throw new Error(data?.error || "Failed to push to Meta.");
      }
    } catch (err) {
      setActionError(err?.message || "Failed to push to Meta.");
      setLaunchError(err?.message || "Failed to push to Meta.");
      setLaunchPhase("error");
    } finally {
      setBusy(false);
    }
  }

  // Commit a successful push result: seed the success card + reconciled
  // checklist stages, then refresh the plan so the panel reflects "pushed".
  function finishLaunchSuccess(result, stages) {
    const success = {
      campaignsCreated: result.campaigns_created || 0,
      adSetsCreated: result.ad_sets_created || 0,
      adsCreated: result.ads_created || 0,
      metaCampaignId: result.meta_campaign_id || null,
      adAccountId: result.ad_account_id || null,
      creativeWarnings: result.creative_warnings || [],
      // Ads whose pictures Blot made. Meta's AI-media box is not in the API, so
      // the modal hands the owner these names on their way to Ads Manager.
      aiLabelAds: result.ai_label_ads || [],
      aiLabelTotal: result.ai_label_total || 0,
      businessId: result.business_id || null,
    };
    setPushWarning(null);
    setPushSuccess(success);
    setLaunchStages(successStages(success, stages));
    setLaunchPhase("success");
    mutatePlan();
    // Refresh the DB row so the status badge + meta link reflect the launch
    // (push linked the campaigns row server-side) without waiting on a focus.
    if (typeof mutateCampaign === "function") mutateCampaign();
  }

  // Take the launched-but-paused campaign tree live on Meta (campaign + ad sets
  // + ads → ACTIVE). Invoked from the success modal's "Go live now". On success
  // the modal flips to its "You're live" state; the plan + health refresh so the
  // panel reflects the live campaign.
  async function handleGoLive() {
    return runStatusAction("go_live");
  }

  /**
   * Start or stop the campaign on Meta. One handler for all three actions so the
   * modal, the plan header and the campaign footer share a single busy/error
   * state and cannot show three different answers at once.
   *
   * ⚠️ Keyed on the campaign, not the plan. On the campaign page the plan is
   * often not loaded, and a plan guard would make Resume silently do nothing.
   *
   * ⚠️ Must refetch the Meta campaign, not just the DB row. The button's state
   * comes from Meta's status. The refetch is awaited so the button stays busy
   * until Meta confirms.
   */
  async function runStatusAction(actionKey) {
    const target = dbRecord?.id || (typeof campaignId === "string" ? campaignId : null);
    if (!target) {
      setGoLiveError("Blot can't tell which campaign this is. Reload and try again.");
      setGoLiveStatus("error");
      return;
    }
    setGoLiveError(null);
    setGoLiveStatus("busy");
    try {
      const res = await fetch(`/api/campaigns/${target}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: actionKey }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        throw new Error(data?.error || "Couldn't change the campaign on Meta. Try it in Ads Manager.");
      }
      // Pull Meta's own view back before releasing the busy state, so the
      // button settles on what Meta says rather than on what we asked for. The
      // returned payload is the fresh read, which is also what the confirmation
      // is written from.
      let fresh = null;
      try {
        fresh = await mutateMetaCampaign?.();
      } catch {
        /* the next revalidation corrects it */
      }
      mutatePlan();
      if (typeof mutateCampaign === "function") mutateCampaign();
      if (typeof refreshHealth === "function") refreshHealth();

      // ⚠️ Activation can half-succeed. The campaign switches on even when an ad
      // refuses, so report the paused children instead of a clean win.
      if (data.child_failures?.length) {
        const n = data.child_failures.length;
        setGoLiveError(`${n} ad(s) stayed paused. Check them in Ads Manager.`);
        setGoLiveStatus("error");
        setStatusToast({
          message: `Campaign is on, but ${n} ${n === 1 ? "ad" : "ads"} stayed paused. Check them in Ads Manager.`,
          tone: "warn",
        });
      } else {
        setGoLiveStatus("done");
        setStatusToast(
          statusToastFor({
            level: "campaign",
            requested: actionKey === "pause" ? "PAUSED" : "ACTIVE",
            effectiveStatus: fresh?.campaign?.effectiveStatus || null,
          }),
        );
      }
    } catch (err) {
      const message = err?.message || "Couldn't change the campaign on Meta.";
      setGoLiveError(message);
      setGoLiveStatus("error");
      setStatusToast({ message, tone: "error" });
    }
  }

  // The launched campaign's Meta id — prefer the DB row, then the id push wrote
  // back into plan_data, then this session's success payload. Drives the
  // post-launch "View Campaign" jump to the live campaign in the Campaigns panel.
  const launchedMetaId =
    dbRecord?.meta_campaign_id ||
    plan?.plan_data?.campaigns?.[0]?.meta_campaign_id ||
    pushSuccess?.metaCampaignId ||
    null;

  // Once launched, the footer's terminal action navigates to the live campaign
  // (a different surface) rather than dead-ending on a disabled "Launched".
  function handleViewCampaign() {
    if (launchedMetaId) navigateToCampaign(launchedMetaId);
  }

  // Link (or change) the product this campaign sells. Persists product_id on the
  // campaigns row and refreshes the header chip. Re-running the analysis costs a
  // full pass, so a newly linked product asks first (the reanalyze confirm modal
  // below). Removing a product (productId === null) never prompts. Returns false
  // on failure so the modal stays open and says so.
  async function handleLinkProduct(productId) {
    if (!dbRecord?.id) return false;
    const linked = productId ? (products.find((p) => p.dbId === productId) || null) : null;
    try {
      const res = await fetch(`/api/campaigns/${dbRecord.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ product_id: productId }),
      });
      if (!res.ok) throw new Error("Failed to link product");

      /**
       * ⚠️ A draft keeps the product in two places and both must move. The
       * campaigns row carries the link. plan_data.product_focus drives the ads,
       * the landing URL, and break-even math. Writing only the row leaves the
       * header naming a different product than the one being built.
       *
       * Only on a draft. A launched plan is a record of what shipped.
       */
      if (showBrief && plan?.id && plan.status !== "pushed") {
        const productUpdate = linked
          ? {
              product_focus: {
                product_id: linked.dbId,
                name: linked.title || null,
                price_cents: linked.price_cents ?? null,
                margin_percent: linked.margin_percent ?? null,
                image_url: linked.images?.[0]?.url || null,
                landing_url: linked.product_url || null,
              },
              price_cents: linked.price_cents ?? null,
              aov_cents: linked.aov_cents ?? null,
              margin_percent: linked.margin_percent ?? null,
            }
          : { product_focus: null };
        const planRes = await fetch(`/api/plans/${plan.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan_data: productUpdate }),
        });
        const planBody = await planRes.json().catch(() => ({}));
        if (!planRes.ok || !planBody?.plan) throw new Error("Failed to move the plan to that product");
        broadcastPlanAdsUpdate(plan.id, { plan: planBody.plan });
      }

      setLinkProductOpen(false);
      if (typeof mutateCampaign === "function") mutateCampaign();
      // The re-analysis offer is for a LIVE campaign whose report can now judge
      // real profit. A draft has no analysis to re-run.
      if (productId && !showBrief) {
        setReanalyzeAfterLink({ id: productId, name: linked?.title || null });
      }
      return true;
    } catch (err) {
      console.warn("[linkProduct]", err?.message);
      return false;
    }
  }

  // Rename the campaign. Writes BOTH the campaigns row (the header's display name)
  // and plan_data.campaign_name (what the Meta push reads) so the edited name is
  // consistent everywhere, then refreshes both caches.
  //
  // ⚠️ Throws on failure. The tree's edit dialog keeps itself open with the reason,
  // and a dialog that closed over an unchanged name would read as a rename that
  // worked. The header's inline editor has no place to show one, so it catches.
  async function renameCampaign(name) {
    const clean = (name || "").trim();
    if (!clean || !dbRecord?.id) throw new Error("Give the campaign a name.");
    const res = await fetch(`/api/campaigns/${dbRecord.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: clean }),
    });
    if (!res.ok) throw new Error("Couldn't rename the campaign. Try again.");
    if (plan?.id) {
      const planRes = await fetch(`/api/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan_data: { campaign_name: clean } }),
      });
      mutatePlan();
      if (!planRes.ok) throw new Error("The campaign was renamed, but its plan kept the old name. Try again.");
    }
    if (typeof mutateCampaign === "function") mutateCampaign();
  }

  const handleRenameCampaign = (name) => renameCampaign(name).catch((err) => {
    console.warn("[renameCampaign]", err?.message);
  });

  // User confirmed re-running the analysis after linking a product. The button
  // holds a spinner through the gate round trips, then switches to the Report
  // tab before starting the run so they watch it stream in.
  // The same start as the Reanalyze button, so it asks the same website question when a recent
  // page read would be reused, and shows the same instant loading state.
  function confirmReanalyze() {
    if (startingReanalyze || report.running) return;
    setReanalyzeAfterLink(null);
    chooseTab("report");
    handleReanalyze();
  }

  /**
   * Blot is writing into this draft from chat right now (fill_campaign_draft).
   *
   * A window event, because the write happens in the chat panel's stream, a
   * different React tree. Ends on `blot:plan-filled`, or on a safety timeout so a
   * stream that dies mid-write cannot leave the form dimmed forever.
   */
  const [blotFilling, setBlotFilling] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    let timer = null;
    const start = () => {
      setBlotFilling(true);
      clearTimeout(timer);
      timer = setTimeout(() => setBlotFilling(false), 120000);
    };
    const stop = () => {
      clearTimeout(timer);
      setBlotFilling(false);
    };
    window.addEventListener("blot:plan-filling", start);
    window.addEventListener("blot:plan-filled", stop);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("blot:plan-filling", start);
      window.removeEventListener("blot:plan-filled", stop);
    };
  }, []);

  // Cohort emptiness drives which footer confirm shows: build-the-ads (empty)
  // vs launch-to-Meta (creatives staged). Read off the same live cohort the
  // readiness check uses.
  const cohortEmpty = (readinessCohort?.creatives?.length || 0) === 0;

  // Creatives are generated eagerly once the plan is complete, with no "Build the
  // ads" click. Auto-fires the same start path without navigating away. The ref
  // limits it to once per plan, and creativePhaseStarted/startingCreatives stop a
  // reload from re-triggering and re-spending credits. Placed after cohortEmpty
  // so every dep is initialized before the dep array reads them.
  const autoStartedRef = useRef(null);
  useEffect(() => {
    if (!showBrief) return;
    // ⚠️ Never on a hand-built campaign. This spends credits on a creative batch
    // with no click. A manual ad box stays empty until the user picks an image or
    // asks Blot for one.
    if (plan?.plan_data?.source === "manual") return;
    if (!plan?.id || !planComplete) return;
    // ⚠️ Wait for the cohort fetch to settle. While loading, cohortEmpty reads
    // true and creativePhaseStarted reads false, so firing would re-send the
    // build directive on every refresh.
    if (readinessCohortLoading) return;
    if (!cohortEmpty || creativePhaseStarted || startingCreatives) return;
    if (autoStartedRef.current === plan.id) return;
    autoStartedRef.current = plan.id;
    handleStartCreatives({ navigate: false });
    // handleStartCreatives is a stable closure over plan; the ref guard makes
    // re-runs no-ops, so we intentionally don't list it as a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBrief, plan?.id, plan?.plan_data?.source, planComplete, readinessCohortLoading, cohortEmpty, creativePhaseStarted, startingCreatives]);

  // Compliance ack surfaces inline on the plan panel for any draft that needs
  // it. The same ack also appears in the Review section's pre-launch gates.
  const showComplianceAck = complianceBlocksPush && isDraft;

  // Header has a subtle resting shadow; scrolling deepens it so the user gets a clear
  // "there's more above" cue without the resting state feeling borderless.
  //
  // ⚠️ ONE CAPTURE LISTENER, NOT A REF PER TAB. The tabs do not agree on who scrolls: the
  // panel's own container carries Meta's Data and Blot's Analysis, while Setup has to keep two
  // of its own, because its structure rail must stay put while the pane beside it moves. A
  // listener bound to a single ref goes deaf the moment the scrolling happens somewhere else,
  // which is exactly how Setup and the Analysis tab ended up with a header that never cast a
  // shadow. Scroll events do not bubble, but they DO capture, so one listener on the root hears
  // every scroller under it and no tab has to report its own position upward.
  //
  // ⚠️ `data-page-scroll` IS WHAT MAKES A SCROLLER COUNT. Mark the containers whose content
  // disappears under the header, and nothing else: a wide table or a chart panning sideways sits
  // at scrollTop 0 forever and would clear the shadow on every horizontal drag.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    function recompute() {
      const panes = root.querySelectorAll("[data-page-scroll]");
      setScrolled(Array.from(panes).some((el) => el.scrollTop > 4));
    }
    recompute();
    root.addEventListener("scroll", recompute, { capture: true, passive: true });
    return () => root.removeEventListener("scroll", recompute, { capture: true });
    // ⚠️ `activeTab` IS A DEP. Each tab brings its own scrollers and its own scroll position,
    // so a shadow earned on one would otherwise sit there over the top of the next.
  }, [campaign, activeTab, showBrief]);

  // Sync tab + view + step to URL so refresh / share-link survives. Mirrors
  // WorkspaceContext's pattern: replaceState (no router push) so the panel
  // and chat scope query params don't trigger a Next.js navigation cycle.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("tab", activeTab);
    if (activeTab === "campaign") {
      url.searchParams.set("view", activeView);
    } else {
      url.searchParams.delete("view");
    }
    if (showBrief && viewedStep) {
      url.searchParams.set("step", viewedStep);
    } else {
      url.searchParams.delete("step");
    }
    window.history.replaceState(null, "", url.toString());
  }, [activeTab, activeView, viewedStep, showBrief]);

  // A fresh open asking for a tab (the chat "View report" card while this
  // campaign is already open) is handled by useCampaignTrail, in the same effect
  // that handles back/forward — see `requestedTab` above. It cannot live here:
  // a step across campaigns bumps navTick and the replay together, and two
  // effects would race to describe the same move.

  // Jump to a step from outside the panel — e.g. the chat card's "Added to ads"
  // badge opening the ad it filled. viewedStep is seeded from the URL at mount
  // only, and this panel stays mounted across opens, so a URL rewrite alone
  // wouldn't move an already-open panel.
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    function onPlanStep(e) {
      const step = e?.detail?.step;
      const forCampaign = e?.detail?.campaignId;
      if (!VALID_STEPS.includes(step)) return;
      if (forCampaign && forCampaign !== campaignId) return;
      setViewedStep(step);
      // Same as the tab above: the card opens the panel first, so the step is
      // already on the stacks and this only says where it ended up.
      landCampaignPlace({ step });
    }
    window.addEventListener("blot:plan-step", onPlanStep);
    return () => window.removeEventListener("blot:plan-step", onPlanStep);
  }, [campaignId, landCampaignPlace]);

  // Rendered in every branch so a successful push keeps the modal mounted even
  // if a background revalidation flips the plan to "pushed" and trips the
  // loading/error early-returns — otherwise the user could lose the Ads
  // Manager link before clicking it.
  const launchModal = (
    <LaunchProgressModal
      isOpen={launchModalOpen}
      phase={launchPhase}
      stages={launchStages}
      result={pushSuccess}
      adAccountId={pushSuccess?.adAccountId}
      warning={pushWarning}
      blocker={pushBlocked}
      errorMessage={launchError}
      busy={busy}
      goLiveStatus={goLiveStatus}
      goLiveError={goLiveError}
      onGoLive={handleGoLive}
      onConfirm={() => handlePush({ confirmed: true })}
      onRetry={() => handlePush({ confirmed: true })}
      onReviewGates={() => { setLaunchModalOpen(false); handleReview(); }}
      onClose={() => setLaunchModalOpen(false)}
    />
  );

  // Loading draws the page's own shape (header, tab bar, rows) so the real
  // content lands on lines already there.
  if (isLoading) {
    return (
      <div className="flex flex-col h-full min-h-0 px-3" role="status" aria-label="Loading campaign">
        <div className="py-3 space-y-2.5">
          <SkeletonBar className="h-5 w-1/2" />
          <SkeletonBar className="h-3 w-1/3" />
        </div>
        <div className="flex items-center gap-4 py-2 border-b border-slate/15">
          <SkeletonBar className="h-3 w-16" />
          <SkeletonBar className="h-3 w-14" />
          <SkeletonBar className="h-3 w-20" />
        </div>
        <SkeletonRows rows={5} thumb={false} label="Loading campaign" className="mt-2" />
        {launchModal}
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="py-12 text-center">
        <p className="text-apricot-deep mb-2">Failed to load campaign</p>
        <p className="text-sm text-slate">{error || `Campaign ${campaignId} not found`}</p>
        {launchModal}
      </div>
    );
  }

  // The campaign's start/stop switch lives in the header on both the plan brief
  // and the live campaign, so there is one switch per screen.
  //
  // `error` is deliberately not passed. The toast already reports every failure,
  // and a second report on the same screen would duplicate it.
  const goLiveForHeader = { status: goLiveStatus, error: null, onAction: runStatusAction };

  // Back to the plan this campaign was built from. The two panels are the same
  // campaign seen from either end — what was decided, and what it is doing — so
  // moving between them should not go through the list.
  function handleViewPlan() {
    const id = dbRecord?.id || campaignId;
    if (id) openPanel("plan", { campaignId: id });
  }

  return (
    // @container establishes the width-query context for the whole detail tree.
    // Panels live in a drag-resizable column whose width is independent of the
    // viewport, so descendants use @min-[...] container queries (not md:/lg:
    // viewport breakpoints) to reshape as the panel is dragged narrower/wider.
    //
    // CurrencyProvider re-declares the unit for this campaign specifically: the
    // panel above supplies the SELECTED account's currency, but a deep link can
    // open a campaign belonging to a different account. Nullish while the fetch
    // is in flight, which inherits rather than resetting to USD.
    <CurrencyProvider currency={accountStatus?.currency}>
    <HeaderActionSlotProvider value={headerActionEl}>
    <div ref={rootRef} className="@container flex flex-col h-full min-h-0">
      <div
        className={`sticky top-0 bg-paper z-10 px-3 transition-shadow duration-200 ${
          scrolled
            ? "shadow-[0_4px_10px_-4px_rgba(38,34,29,0.13)]"
            : "shadow-[0_1px_2px_-1px_rgba(38,34,29,0.04)]"
        }`}
      >
        <CampaignHeader
          campaign={campaign}
          vm={headerVm}
          // Shown on the draft as well as the live campaign: while building, the
          // product is the one piece of context every other decision hangs off,
          // and it stays one click from being changed.
          product={linkedProduct}
          onLinkProduct={plan?.status === "pushed" ? null : () => setLinkProductOpen(true)}
          wentLiveAt={dbRecord?.went_live_at}
          adReview={adReview}
          stage={showBrief ? null : stage}
          onRename={handleRenameCampaign}
          canEditName={showBrief && plan?.status !== "pushed"}
          chatCampaignId={dbRecord?.id || campaignId}
          goLive={goLiveForHeader}
          rightSlot={showBrief ? <div ref={setHeaderActionEl} className="flex items-center" /> : null}
        />
        {!showBrief && (
          <CampaignTabs
            activeTab={activeTab}
            onTabChange={chooseTab}
            datePreset={datePreset}
            onDatePresetChange={setDatePreset}
            fetchedAt={metaNumbers.fetchedAt}
            onRefresh={metaNumbers.refresh}
            startDate={campaign?.startTime}
            rightSlot={
              reportActive ? (
                <ReportControls
                  running={report.running}
                  starting={startingReanalyze}
                  refreshing={healthRefreshing}
                  onReanalyze={handleReanalyze}
                  nudge={reanalyzeNudge}
                  hasReport={!!health}
                  analysisHistory={analysisHistory}
                  selectedAnalysisId={selectedAnalysisId}
                  onSelectAnalysis={setSelectedAnalysisId}
                />
              ) : null
            }
          />
        )}
      </div>
      {/* The DRAFT BUILDER — the campaign as a tree, whatever is selected beside
          it, one action at the bottom. It owns its own scrolling and footer, so
          it sits outside the live-campaign scroll container below. Drafts build
          here; once launched, the draft view keeps showing it as a read-only
          record with a "View campaign" footer. */}
      {showBrief && (
        <div className="flex-1 min-h-0 px-3">
          <DraftBuilder
            plan={plan}
            campaignId={dbRecord?.id || campaignId}
            onRenameCampaign={renameCampaign}
            // A deleted draft has no page to stay on. Its list is where it was.
            onCampaignDeleted={() => openPanel("campaigns", { listTab: "drafts" })}
            planData={plan?.plan_data}
            creatives={readinessCohort?.creatives || []}
            completeness={completeness}
            loading={isPlanLoading || readinessCohortLoading}
            isEditable={plan?.status !== "pushed" && !generatingCreatives}
            viewedStep={resolvedStep}
            setViewedStep={chooseStep}
            filling={blotFilling}
            generating={generatingCreatives}
            generatingOnly={generatingOnly}
            onLaunch={handlePush}
            onViewCampaign={handleViewCampaign}
            isLaunched={plan?.status === "pushed" || !!pushSuccess}
            /* The monitoring agent Blot made with this plan. Built here rather than inside the
               builder because the live status lives on the campaign row, and "live" is the one
               fact that decides whether a report is actually coming. */
            autoAgent={(
              <AutoAgentChip
                campaign={dbRecord}
                campaignEntityId={dbRecord?.id || campaignId}
                fallbackName={plan?.plan_data?.campaign_name || null}
              />
            )}
            launchBlocked={!creativesReady || !adSetsReady || !adSetsCovered || hardGateBlocked || complianceBlocksPush}
            busy={busy || startingCreatives || applyingPlanEdit}
            renderCampaign={() => (
              <PlanTab
                campaign={campaign}
                showComplianceAck={showComplianceAck}
                onComplianceAck={() => setComplianceAck(true)}
                // ⚠️ THE THROWING ONE, not handleRenameCampaign. The inline field
                // shows the reason a rename failed; the swallowing wrapper is for
                // callers with nowhere to put it.
                onRenameCampaign={renameCampaign}
              />
            )}
            renderAdSet={(index, api) => (
              <PlanAdSetsTab
                campaign={campaign}
                selectedIndex={index}
                hideRail
                onGoToCampaign={api?.goToCampaign}
              />
            )}
            renderAd={() => <CreativesTab campaign={campaign} hideNav />}
            renderReview={({ goToAd }) => (
              <LaunchReviewView
                plan={plan}
                planAudience={planAudience}
                complianceRequired={complianceRequired}
                complianceAck={complianceAck}
                onComplianceAck={() => setComplianceAck(true)}
                onAudienceRefresh={refreshCustomerLists}
                creativesReady={creativesReady}
                creativesCompleteCount={creativesCompleteCount}
                creativesTotal={creativesTotal}
                adSetCoverage={adSetCoverage}
                onGoToForm={() => chooseStep("creative")}
                onGoToAd={goToAd}
              />
            )}
            status={generatingCreatives ? ({ ads, goToAd }) => (
              <GeneratingStatus
                // Already on Ads: the button would go nowhere, so it drops out.
                onViewAds={resolvedStep === "creative" ? null : () => chooseStep("creative")}
                onCancel={handleCancelGeneration}
                done={creativesCompleteCount}
                total={creativesTotal}
                // The time range is for the ads this build makes, not the whole draft.
                inBuild={adsInBuild(getPhaseState(readinessCohort?.locked_state).generation_progress, { done: creativesCompleteCount, total: creativesTotal })}
                // One row per ad, ticked as it lands; a finished one opens read-only.
                ads={ads}
                onGoToAd={goToAd}
                // The build's own start, so the clock survives a reload.
                startedAt={getPhaseState(readinessCohort?.locked_state).generation_progress?.started_at || null}
              />
            ) : null}
          />
        </div>
      )}
      {/* Setup owns its own scrolling: the structure rail has to stay put while the pane
          beside it scrolls, which cannot happen if the whole tab scrolls as one block.
          The side inset lives here, once, so the three tabs cannot drift apart. The
          analysis is a read, centred in wide margins. Meta's Data and Setup open on a
          left menu, and a menu belongs on the edge, lined up under the tab labels
          (px-3, the header's inset), so only their right side takes the wide margin.
          Each tab starts 20px (pt-5) below the tabs.
          The boundary is what a drawer opened from a tab (Setup's ad preview) covers:
          the panel below the tabs, not the whole screen. It sits OUTSIDE the scroller
          so the drawer stays put while the page under it scrolls. */}
      <DrawerBoundary className={`flex-1 min-h-0 flex flex-col ${showBrief ? "hidden" : ""}`}>
      <div
        ref={scrollRef}
        data-page-scroll=""
        hidden={showBrief}
        className={`flex-1 min-h-0 ${activeTab === "report" ? "px-4 sm:px-10" : "pl-3 pr-4 sm:pr-10"} ${activeTab === "setup" ? "min-h-0 overflow-hidden" : "overflow-y-auto"}`}
      >
        {/* Report tab — live campaigns only. The on-demand analysis as a memo:
            the read, the recommended moves, then the numbers as collapsed evidence. */}
        {activeTab === "report" && !isDraft && (
          <ReportTab
            scrollRef={scrollRef}
            health={readHealth}
            analyzedAt={health?.computed_at}
            readLoading={viewingHistory && historicalLoading}
            historicalAt={selectedAnalysisAt}
            onBackToLatest={() => setSelectedAnalysisId(null)}
            moveData={moveData}
            report={report}
            starting={startingReanalyze}
          />
        )}
        {/* !showBrief, not !isDraft: under planView `campaign` is the DB row, and Setup
            reads the live Meta shape. Before launch the plan is the truth, not Meta. */}
        {activeTab === "setup" && !showBrief && (
          <SetupTab
            campaignId={metaIdForFetch}
            campaign={campaign}
            plan={plan}
            onChanged={() => { mutateMetaCampaign(); refreshHealth(); }}
          />
        )}
        {activeTab === "campaign" && !isDraft && (
          <CampaignTabView
            campaign={campaign}
            datePreset={datePreset}
            activeView={activeView}
            onViewChange={chooseView}
            accountStatus={accountStatus}
          />
        )}
      </div>
      {/* Inside the boundary, under the scroller: it stays put while the tab scrolls, and a
          drawer opened from a tab (Setup's ad preview) still covers it. */}
      <PageChangedModal
        since={pageConfirm?.since || null}
        onClose={() => setPageConfirm(null)}
        onAnswer={(refreshPages) => { setPageConfirm(null); startReanalyze({ refreshPages }); }}
      />
      {!showBrief && !isDraft && (
        <MovesDrawer
          data={moveData}
          streaming={reportStreaming}
          writing={!!(report.running && (report.stream?.headline || report.stream?.body))}
          refreshing={healthRefreshing}
          analyzedAt={health?.computed_at}
          campaignId={metaIdForFetch}
          onRefresh={refreshHealth}
          onPlatformCta={handlePlatformCta}
        />
      )}
      </DrawerBoundary>
      {/* The way back to the plan this campaign was built from, and the agent watching it.
          ⚠️ THE AGENT BELONGS ON THIS SIDE TOO, not only in the draft builder. A campaign
          imported from Meta has no plan and so never passed through the builder at all, which
          made Settings the only door to monitoring for exactly the campaigns that are already
          spending money. The footer renders for either half now, so an imported campaign gets
          the bar it never had.
          ⚠️ `dbRecord?.id` WITH NO FALLBACK TO `campaignId`. An agent is addressed by the
          campaigns row UUID, and this page can be opened with a Meta numeric id; falling back
          would hand the scheduler an id it cannot resolve. No row means no chip, which is the
          honest answer for a campaign Blot has not synced yet. */}
      {!showBrief && (
        <PlanLinkFooter
          onViewPlan={plan?.id ? handleViewPlan : null}
          autoAgent={dbRecord?.id ? (
            <AutoAgentChip campaign={dbRecord} fallbackName={campaign?.name || null} />
          ) : null}
        />
      )}
      <Toast
        message={statusToast?.message}
        tone={statusToast?.tone}
        isOpen={!!statusToast}
        onDismiss={() => setStatusToast(null)}
      />
      {launchModal}
      {linkProductOpen && (
        <LinkProductModal
          currentProductId={dbRecord?.product_id || null}
          onLink={handleLinkProduct}
          onClose={() => setLinkProductOpen(false)}
        />
      )}
      <Modal
        isOpen={!!reanalyzeAfterLink}
        onClose={() => !startingReanalyze && setReanalyzeAfterLink(null)}
        closeOnBackdrop={!startingReanalyze}
        closeOnEscape={!startingReanalyze}
        title="Re-run the analysis?"
      >
        <p className="text-sm text-slate mb-6 text-center">
          {reanalyzeAfterLink?.name
            ? `Blot can re-analyze this campaign now that it knows you're selling ${reanalyzeAfterLink.name}. That refreshes the profit verdict with real margin. Run it now?`
            : "Blot can re-analyze this campaign now that it has product context. That refreshes the profit verdict with real margin. Run it now?"}
        </p>
        <div className="flex gap-3">
          <Button
            variant="secondary"
            className="flex-1"
            disabled={startingReanalyze}
            onClick={() => setReanalyzeAfterLink(null)}
          >
            Not now
          </Button>
          <Button
            variant="primary"
            className="flex-1"
            loading={startingReanalyze}
            onClick={confirmReanalyze}
          >
            {startingReanalyze ? "Starting" : "Re-analyze"}
          </Button>
        </div>
      </Modal>
    </div>
    </HeaderActionSlotProvider>
    </CurrencyProvider>
  );
}
