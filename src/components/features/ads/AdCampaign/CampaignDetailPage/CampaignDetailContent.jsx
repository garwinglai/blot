"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { CurrencyProvider } from "@/contexts/CurrencyContext";
import { useMetaCampaign, useMetaAds, useCampaignHealth, useProducts } from "@/hooks";
import { useCampaign, useCampaignPlan, useCampaignAnalysis } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData } from "@/hooks/plan";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { PHASE_STATE_KEY, PHASE_STATUSES, getPhaseState } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { resolveListFromPlan } from "@/lib/audiences/resolveListFromPlan";
import { getIndustryByLabel, resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";
import CampaignHeader from "./CampaignHeader";
import PlanLinkFooter from "./PlanLinkFooter";
import { statusToastFor } from "./shared";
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
import CampaignPlanView from "./CampaignPlanView";
import GeneratingBanner from "./GeneratingBanner";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import { getAdSetCoverage } from "@/lib/ads/plan/adSetReadiness";
import { buildCompleteness } from "@/lib/ads/plan/completeness";
import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import LaunchReviewView from "./LaunchReviewView";
import LaunchProgressModal from "./LaunchProgressModal";
import { INITIAL_STAGES, applyStage, successStages, consumeLaunchStream } from "./LaunchProgressModal/launchSteps";
import LinkProductModal from "./LinkProductModal";
import { Modal, Button, Toast, SkeletonBar, SkeletonRows } from "@/components/ui";
import { resolveCampaignFetchTarget } from "@/lib/ads/business/resolveCampaignFetchTarget";
import { summarizeAdReview } from "@/lib/ads/adReviewStatus";
import { gateCreditsOrSignal, freeLimitGateOrSignal } from "@/lib/billing/preflightClient";
import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";

// ⚠️ THE TWO LOCAL COMPLETENESS HELPERS THAT USED TO LIVE HERE ARE GONE.
// isPlanComplete and areAdSetsComplete each re-derived "is this filled in?" from
// plan_data, while the nav derived it a third way from the cohort — so the
// footer could report a step done over a page showing an unchecked row. They now
// come from lib/ads/plan/completeness, which the builder's nav tree and the chat
// prompt read too. One answer, three surfaces.
//
// (isPlanComplete also had a check that could never fail: it read region through
// pickCurrentCountry, which falls back to "US" so a display row always renders.)

const VALID_TABS = ["campaign", "report", "setup"];
const VALID_VIEWS = ["campaign", "adsets", "ads", "assets"];
// "adsets" is only navigable when the Ad Sets flow is on, but it stays a valid
// step key here so a deep-linked ?step=adsets resolves instead of 404-ing to a
// blank; the render + footer gate it behind the flag.
// "strategy" is the Campaign Plan — Blot's reasoning about the campaign, which
// sits above the Meta tree rather than in it. See CampaignPlanView.
const VALID_STEPS = ["strategy", "plan", "adsets", "creative", "launch"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Wizard collapse (§4.5): the locked 4-state ladder is gone. A draft plan is a
// single live panel — every section (Plan / Creatives / Review) is always
// reachable, the plan stays editable until push, and the two real confirm
// points (build-the-ads, launch-to-Meta) live in the footer. No section is
// locked behind a status, so there's nothing to "unlock" and nothing to rewind.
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

export default function CampaignDetailContent({ campaignId, initialTab, navTick, planView = false }) {
  const searchParams = useSearchParams();
  const { navigateToCampaign, setChatScopeCampaignName, openPanel } = useWorkspace();

  const [activeTab, setActiveTab] = useState(() => {
    // initialTab (from the opening panelData, e.g. the chat "View report" card)
    // wins over the URL so we land on the requested tab immediately.
    if (VALID_TABS.includes(initialTab)) return initialTab;
    const t = searchParams?.get("tab");
    return VALID_TABS.includes(t) ? t : "campaign";
  });
  const [activeView, setActiveView] = useState(() => {
    const v = searchParams?.get("view");
    return VALID_VIEWS.includes(v) ? v : "campaign";
  });
  const [viewedStep, setViewedStep] = useState(() => {
    const s = searchParams?.get("step");
    return VALID_STEPS.includes(s) ? s : null;
  });
  const [datePreset, setDatePreset] = useState("maximum");
  const [scrolled, setScrolled] = useState(false);
  const scrollRef = useRef(null);

  // Resolve UUID → meta_campaign_id for live Meta fetches. See
  // resolveCampaignFetchTarget for the gate logic + rationale. Single-row
  // fetch — list-of-campaigns lives in the Campaigns panel, this surface
  // only needs one row and shouldn't block the panel render on the full
  // list + health-scores join.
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
  const fetchMetaId = showBrief ? null : metaIdForFetch;

  const { campaign: metaCampaign, accountStatus, isLoading: metaLoading, error: metaError, mutate: mutateMetaCampaign } = useMetaCampaign(fetchMetaId, { datePreset });
  const { health, diagnoses, actions, dismissed, ledger, ledgerDismissed, completed, ledgerCompleted, analysisHistory, mutate: refreshHealth } = useCampaignHealth(fetchMetaId);

  // Meta review, live, for the header chip.
  //
  // ⚠️ THE COUNT COMES FROM THE ADS, BECAUSE THAT IS THE ONLY PLACE IT EXISTS.
  // Probing a campaign mid-review returns campaign ACTIVE and ad set ACTIVE with
  // one ad PENDING_REVIEW underneath — there is no campaign-level review status
  // to read, and a chip driven off the campaign would say nothing was in review
  // while an ad sat queued.
  //
  // Same SWR key CampaignTabView already preloads and AdsTab reads, so this
  // shares their cache rather than adding a fetch on the campaign view. It polls
  // ONLY while something is actually pending: review clears on Meta's schedule,
  // not the owner's, so waiting for them to click would mean the chip lies for
  // however long they leave the page open. The moment the summary comes back
  // empty the interval goes to 0 and the polling stops on its own.
  const { ads: liveAds } = useMetaAds({
    campaignId: fetchMetaId,
    datePreset,
    // A function, not a number, so the poll is decided by the answer that just
    // came back rather than by a flag we would have to keep in sync with it.
    // The last ad clearing review sets this to 0 on the very next tick, so the
    // polling ends itself and never needs turning off.
    refreshInterval: (latest) => {
      const pending = summarizeAdReview(latest?.ads);
      return pending && pending.inReview > 0 ? 120_000 : 0;
    },
  });
  const adReview = useMemo(() => summarizeAdReview(liveAds), [liveAds]);

  // Report controls (window filter + Reanalyze) live in the tabs row; the body is
  // ReportTab. The hook owns the state and only acts while the Report tab shows.
  const reportActive = activeTab === "report" && !isDraft;
  const report = useCampaignReport({
    campaignId: metaIdForFetch,
    health,
    onRefresh: refreshHealth,
    enabled: reportActive,
  });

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
  /**
   * True from the click until the run is actually running.
   *
   * ⚠️ TWO NETWORK ROUND-TRIPS HAPPEN BEFORE `report.running` EVER GOES TRUE, and the button said
   * "Reanalyze" through both of them. On anything but a fast connection that is half a second of a
   * button that looks untouched after a click — so the owner clicks it again, and a second analysis
   * starts behind the first. The gates cannot move (they are what stops a wasted run), so the
   * feedback has to start before them. Shared with the post-link confirm modal below, which hit the
   * same problem first.
   */
  const [startingReanalyze, setStartingReanalyze] = useState(false);
  const handleReanalyze = useCallback(async () => {
    if (startingReanalyze || report.running) return;
    // Set BEFORE the first await, so the button changes on the same frame as the click rather than
    // after the gates answer.
    setStartingReanalyze(true);
    // Cleared here too — the cue has been acted on, whatever the gates decide.
    setReanalyzeNudge(false);
    setSelectedAnalysisId(null); // a new run always shows the fresh read, not a history view
    try {
      // Free plan gets 1 analysis run — check that first (subscribe prompt), then credits
      // (add-credits modal). Sequential on purpose: run in parallel, a free user who is ALSO out of
      // credits fails both and gets two modals stacked on each other.
      if (!(await freeLimitGateOrSignal("analysis"))) return;
      if (!(await gateCreditsOrSignal())) return;
      await report.runReport?.();
    } finally {
      setStartingReanalyze(false);
    }
  }, [report, startingReanalyze]);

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
  // Loading: drafts wait on dbCampaigns; pushed-via-UUID waits on BOTH the
  // db lookup (to resolve the Meta ID) and the Meta fetch itself; pushed-via-
  // Meta-ID just waits on Meta.
  // Treat "still revalidating" as loading ONLY when we don't yet have the
  // record — otherwise we'd flash the full-panel spinner every time SWR
  // background-refetches /api/campaigns (e.g. on window focus after a macOS
  // Space switch), wiping PlanBriefV5 off-screen until the fetch lands.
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

  // Hoisted so the Reanalyze control can live in the tab row. SWR dedupes by
  // key, so OverviewTab calling these hooks again is free (shared cache).
  // Synthesis only fetches when a plan exists — preserves cost gate. Drafts
  // skip synthesis entirely (it operates on Meta insights).
  const { plan, isLoading: isPlanLoading, mutate: mutatePlan } = useCampaignPlan(campaign?.id);
  // Phase 6: pre-launch hard-gate state. Drives the launch button disable
  // on the footer when Meta account / page / funding source aren't ready.
  // Wizard collapse: fires for any live (non-pushed) plan now, since launch is
  // available throughout draft rather than only at a "creatives_approved" gate.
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
  // Fall back to the imported product's default asset image when the plan's
  // product.image_url is null (older plans were generated before product
  // images were captured). Match by shopify_product_id; otherwise use the
  // first imported product's first image so the header isn't a grey square.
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

  // Wizard footer state. Lifted out of PlanBrief so the footer can render as a
  // sibling of the scroll container — that lets it sit flush against the panel
  // bottom with no scroll-container padding between it and the panel edge.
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

  // Creatives readiness — chat-driven model: every cohort row must reach
  // "complete" status before approve-creatives unlocks. Generated_ads only
  // exist post-bridge (at approve-creatives time) so we read directly from
  // creative_cohort_drafts.
  // Load for any brief surface (incl. a launched plan in the Plan panel) so the
  // Creatives step + dot stay accurate post-launch, not just during draft.
  const { draft: readinessCohort, isLoading: readinessCohortLoading, refresh: refreshReadinessCohort } = useCohortDraft(
    showBrief && plan?.id ? plan.id : null,
  );
  // The creative phase has begun once the start route has written phase_state
  // onto the cohort draft (it does this server-side before the request
  // returns). This is persisted and survives refresh — unlike cohortEmpty,
  // which stays true until Blot fills the first box during chat. It's what
  // flips the footer off "Build the ads" and onto the disabled "Review" step.
  const creativePhaseStarted = !!readinessCohort?.locked_state?.[PHASE_STATE_KEY];
  // The batch is actively building. Drives the floating "Generating creatives…"
  // card above the footer — one card for the whole brief, so it reads the same
  // on Campaign / Ad sets / Ads / Review instead of each page carrying its own.
  const generatingCreatives =
    getPhaseState(readinessCohort?.locked_state).status === PHASE_STATUSES.GENERATING;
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

  // viewedStep drives which section the panel renders (Plan / Creatives /
  // Review). Every section is always reachable now — viewedStep is pure
  // navigation, not a status-gated lock.
  const resolvedStep = viewedStep || defaultViewedStep();

  /**
   * What this draft is still short of, at every level.
   *
   * ⚠️ THIS USED TO BE THREE SEPARATE READS — a local isPlanComplete, a local
   * areAdSetsComplete, and a per-ad check inside the nav. They answered the same
   * question from different data and could disagree, which is how the footer
   * came to say "done" over a page showing an unchecked row. lib/ads/plan/
   * completeness is now the single answer, shared with the builder's nav tree
   * and with what Blot is told is missing in chat.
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
  // Per-ad-set coverage — every ad set must carry at least one complete ad
  // before launch. Closes the gap where a manually-added ad set with no ads
  // still passed the loose length>0 checks. Only enforced with >1 ad set; a
  // single consolidated set is already covered by the "Creatives ready" gate.
  const adSetCoverage = getAdSetCoverage(plan?.plan_data, readinessCohort?.creatives || []);
  const adSetsCovered = getAdSets(plan?.plan_data).length <= 1 || adSetCoverage.allCovered;

  // Pre-launch audience check fires for any live draft with a plan (launch is
  // reachable throughout draft now). The list cache is SWR-shared.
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

  // Start the creative phase (the "build the ads" confirm point). No status
  // flip — the plan stays draft (wizard collapse). Initializes phase_state on
  // cohort_drafts via the creative-phase-start route (deterministic asset
  // reconciliation so Blot's first reply cites real numbers), then dispatches
  // the directive through the standard chat orchestration. Idempotent: hitting
  // it again on an existing cohort just re-opens the discussion.
  async function handleStartCreatives({ navigate = true } = {}) {
    if (!plan?.id || startingCreatives) return;
    // Building ads fires an LLM turn — gate on credits first.
    if (!(await gateCreditsOrSignal())) return;
    setActionError(null);
    // Hold the loading state — cleared by the effect below once phase_state is
    // observed on the cohort draft, NOT here. Setting it false right after the
    // dispatch (the old finally block) re-enabled the button before the cohort
    // and chat had spun up, which let the user fire "Build the ads" twice.
    setStartingCreatives(true);
    try {
      // Show the Creatives section so the user watches the build happen. In the
      // Ad Sets flow this fires eagerly (auto, at plan time), so we DON'T yank
      // the user's view — they navigate freely while ads build in the background.
      if (navigate) setViewedStep("creative");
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

  // Advance to the Review step (the "Review" footer confirm). Reveals the third
  // wizard dot — the launch-readiness checklist (pixel, Meta account, funding)
  // only matters once the ads are staged, so it stays hidden until here.
  function handleReview() {
    setViewedStep("launch");
  }

  // `confirmed` is the user's explicit "Launch anyway" from inside the modal —
  // it tells the server to skip the soft-warn gate. The footer's Launch button
  // ALWAYS calls this with confirmed=false, so every launch from the footer
  // re-runs the checks and re-shows any warning. Only the modal's confirm button
  // passes confirmed=true. This is why dismissing the warning and clicking
  // Launch again can't silently launch.
  async function handlePush({ confirmed = false } = {}) {
    if (!plan?.id) return;
    // Free-plan gate ON CLICK — before opening the launch modal or touching the
    // server. A free user who already launched their one campaign sees the
    // subscribe prompt immediately. Server push gate is the backstop.
    if (!(await freeLimitGateOrSignal("campaign"))) return;
    setActionError(null);
    setPushBlocked(null);
    // Catch hard blockers before the modal: if a pre-launch gate or the special
    // category ack is unmet, route the user to the Review step where each gate
    // carries its own one-click fix — never open a launch modal that can't
    // succeed. The footer already disables Launch in these states; this is the
    // belt-and-suspenders for any path that reaches push anyway.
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
        body: JSON.stringify({ confirmed }),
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
      // Free plan already used its 1 campaign → close the launch modal and show
      // the subscribe prompt instead of a launch error.
      if (res.status === 402 && data?.error === "free_limit") {
        setLaunchModalOpen(false);
        setLaunchPhase("idle");
        window.dispatchEvent(new CustomEvent("blot:free-limit", { detail: { limit: data.limit || "campaign" } }));
        return;
      }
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
   * ⚠️ KEYED ON THE CAMPAIGN, NOT THE PLAN. This used to open with
   * `if (!plan?.id) return;` — and on the campaign page the plan is resolved
   * through the Meta id and often isn't loaded, so Resume did nothing at all,
   * silently, with no error and no request. Every surface that shows a campaign
   * has the campaign; only some of them have its plan.
   *
   * ⚠️ IT MUST REFETCH THE META CAMPAIGN, NOT JUST THE DB ROW. The button's
   * state is derived from Meta's own status, and this used to refresh only the
   * campaigns row and the plan — so after a successful Resume the page kept
   * rendering the status Meta had BEFORE the change, and the button went on
   * offering to resume an already-running campaign. The refetch is awaited so
   * the button stays busy until Meta has confirmed, rather than flipping on our
   * say-so and correcting itself a second later.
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

      // ⚠️ AN ACTIVATION CAN HALF-SUCCEED. The tree activation switches the
      // campaign on even when an ad refuses, so it would read live with
      // something under it still paused. Say so rather than report a clean win.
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
  // campaigns row and refreshes the header chip. We no longer auto-run the
  // analysis: linking a product changes the profit verdict, but re-running costs
  // a full analysis pass, so when a product is actually linked we ask first (see
  // the reanalyze confirm modal below). Removing a product (productId === null)
  // never prompts — there's no new context to fold in. mutateCampaign refreshes
  // the header chip without waiting on a focus. Returns false on failure so the
  // modal can keep itself open and say so rather than closing on a failed save.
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
       * ⚠️ A DRAFT KEEPS THE PRODUCT IN TWO PLACES, AND BOTH HAVE TO MOVE.
       * The campaigns row carries the durable link; plan_data.product_focus is
       * what the ads are written from, what the landing URL comes from, and what
       * the break-even math reads. Writing only the row would leave the header
       * naming one product over a campaign still being built for another —
       * silently, because nothing on screen compares them. Same reason
       * handleRenameCampaign writes the name to both.
       *
       * Only on a draft: a launched campaign's plan is a record of what shipped,
       * and rewriting it to match a late product link would falsify it.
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

  // Rename the campaign from the header. Writes BOTH the campaigns row (the
  // header's display name) and plan_data.campaign_name (what the Meta push reads)
  // so the edited name is consistent everywhere. Optimistic mutate on both caches.
  async function handleRenameCampaign(name) {
    const clean = (name || "").trim();
    if (!clean || !dbRecord?.id) return;
    try {
      const res = await fetch(`/api/campaigns/${dbRecord.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: clean }),
      });
      if (!res.ok) throw new Error("Failed to rename campaign");
      if (plan?.id) {
        await fetch(`/api/plans/${plan.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ plan_data: { campaign_name: clean } }),
        });
        mutatePlan();
      }
      if (typeof mutateCampaign === "function") mutateCampaign();
    } catch (err) {
      console.warn("[renameCampaign]", err?.message);
    }
  }

  // User confirmed re-running the analysis after linking a product. The gates are
  // network round-trips, so the button holds a spinner until they clear — otherwise
  // the modal just sits there looking dead. Then we land them on Blot's Analysis
  // (where the run streams in) before kicking the run off, so they watch it write
  // instead of being left on the tab they linked from with nothing happening.
  async function confirmReanalyze() {
    if (startingReanalyze) return;
    setStartingReanalyze(true);
    try {
      if (!(await freeLimitGateOrSignal("analysis"))) return;
      if (!(await gateCreditsOrSignal())) return;
      setSelectedAnalysisId(null); // a new run always shows the fresh read
      setActiveTab("report");
      if (typeof report.runReport === "function") report.runReport();
      setReanalyzeAfterLink(null);
    } finally {
      setStartingReanalyze(false);
    }
  }

  /**
   * Blot is writing into this draft from chat right now (fill_campaign_draft).
   *
   * A window event rather than a prop or a poll: the write happens in a stream
   * running in the chat panel, a different tree entirely, and the same pattern
   * already carries blot:plan-step and blot:ledger-updated between them. Ends on
   * `blot:plan-filled` — and also on a safety timeout, because a stream that
   * dies mid-write would otherwise leave the form dimmed forever with no way
   * back except a reload.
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

  // Ad Sets flow: creatives are generated EAGERLY at plan time — no "Build the
  // ads" click. Once the plan is complete and the creative phase hasn't started,
  // auto-fire the same start path (without navigating away). Guarded by a ref so
  // it fires at most once per plan, and by creativePhaseStarted/startingCreatives
  // so a reload after generation began never re-triggers (the route is idempotent
  // too, but we don't want to re-burn credits or re-open chat). Placed after
  // cohortEmpty so every dep is initialized before the dep array reads them.
  const autoStartedRef = useRef(null);
  useEffect(() => {
    if (!showBrief) return;
    /**
     * ⚠️ NEVER ON A HAND-BUILT CAMPAIGN. This fires a creative batch — real
     * credits, real images — the moment a plan reads complete, with no click.
     * That is right for a Blot-built plan: the owner asked Blot to build the
     * whole thing and the ads are part of it. It is wrong for someone filling
     * the form in themselves, who has not asked for anything to be generated
     * and may be planning to upload their own. A manual ad box stays empty
     * until they pick an image or ask Blot for one.
     */
    if (plan?.plan_data?.source === "manual") return;
    if (!plan?.id || !planComplete) return;
    // WAIT for the cohort fetch to settle before deciding. On a reload the draft
    // loads as null, so cohortEmpty reads true and creativePhaseStarted reads
    // false for a beat — firing here would re-send "Let's build the ads." on
    // every refresh. Once loaded, a plan whose phase already started reads
    // creativePhaseStarted=true and is correctly skipped.
    if (readinessCohortLoading) return;
    if (!cohortEmpty || creativePhaseStarted || startingCreatives) return;
    if (autoStartedRef.current === plan.id) return;
    autoStartedRef.current = plan.id;
    handleStartCreatives({ navigate: false });
    // handleStartCreatives is a stable closure over plan; the ref guard makes
    // re-runs no-ops, so we intentionally don't list it as a dep.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showBrief, plan?.id, plan?.plan_data?.source, planComplete, readinessCohortLoading, cohortEmpty, creativePhaseStarted, startingCreatives]);

  // Compliance ack surfaces inline on the live plan panel for any draft that
  // needs it (the same ack also appears in the Review section's pre-launch
  // gates). No status gate — drafts are always editable now.
  const showComplianceAck = complianceBlocksPush && isDraft;

  // Header has a subtle resting shadow; scrolling deepens it so the user
  // gets a clear "there's more above" cue without the resting state feeling
  // borderless.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    function onScroll() {
      setScrolled(el.scrollTop > 4);
    }
    onScroll();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => el.removeEventListener("scroll", onScroll);
  }, [campaign]);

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

  // ⚠️ A "plan" TAB USED TO BE FORCED HERE so the hidden tab row would still
  // render the brief. The builder renders off showBrief directly and owns its
  // own navigation, so forcing a tab that was never in VALID_TABS steered
  // nothing and only wrote tab=plan into the URL.

  // When a fresh open requests a tab (e.g. the chat "View report" card while the
  // campaign panel is already open), switch to it. Keyed on navTick so each
  // click re-applies; ignored for drafts and invalid tabs (e.g. "Back to list").
  useEffect(() => {
    if (!isDraft && VALID_TABS.includes(initialTab)) setActiveTab(initialTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navTick]);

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
    }
    window.addEventListener("blot:plan-step", onPlanStep);
    return () => window.removeEventListener("blot:plan-step", onPlanStep);
  }, [campaignId]);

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

  // ⚠️ A SPINNER IN THE MIDDLE OF NOTHING → THE PAGE'S OWN SHAPE. Opening a
  // campaign used to blank the panel down to a centred spinner, then paint a
  // header, a tab bar and a body all at once. The shape of this screen is known
  // before the campaign is, so it is drawn first and the real header lands on
  // the lines already there. The Campaigns back-link above this is owned by the
  // panel and never left in the first place.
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

  // The campaign's start/stop switch, now the header's on both surfaces — the
  // plan brief and the live campaign — so there is one switch per screen and no
  // question about which is real.
  //
  // `error` is deliberately not passed: the toast fires on every failure in both
  // views and carries the outcome, and two reports of one failure on one screen
  // is a question about which of them is real.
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
    <div className="@container flex flex-col h-full min-h-0">
      <div
        className={`sticky top-0 bg-paper/70 z-10 px-3 transition-shadow duration-200 ${
          scrolled
            ? "shadow-[0_2px_8px_-2px_rgba(15,23,42,0.06)]"
            : "shadow-[0_1px_2px_-1px_rgba(15,23,42,0.03)]"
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
          onRename={handleRenameCampaign}
          canEditName={showBrief && plan?.status !== "pushed"}
          chatCampaignId={dbRecord?.id || campaignId}
          goLive={goLiveForHeader}
          rightSlot={showBrief ? <div ref={setHeaderActionEl} className="flex items-center" /> : null}
        />
        {!showBrief && (
          <CampaignTabs
            activeTab={activeTab}
            onTabChange={setActiveTab}
            datePreset={datePreset}
            onDatePresetChange={setDatePreset}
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
            planData={plan?.plan_data}
            creatives={readinessCohort?.creatives || []}
            completeness={completeness}
            loading={isPlanLoading || readinessCohortLoading}
            isEditable={plan?.status !== "pushed" && !generatingCreatives}
            viewedStep={resolvedStep}
            setViewedStep={setViewedStep}
            filling={blotFilling}
            onLaunch={handlePush}
            onViewCampaign={handleViewCampaign}
            isLaunched={plan?.status === "pushed" || !!pushSuccess}
            launchBlocked={!creativesReady || !adSetsReady || !adSetsCovered || hardGateBlocked || complianceBlocksPush}
            busy={busy || startingCreatives || applyingPlanEdit}
            renderCampaign={() => (
              <PlanTab
                campaign={campaign}
                isDraft={isDraft}
                showComplianceAck={showComplianceAck}
                onComplianceAck={() => setComplianceAck(true)}
              />
            )}
            renderStrategy={() => (
              <CampaignPlanView
                plan={plan}
                loading={isPlanLoading || readinessCohortLoading}
                // The angles the strategy is actually testing live on the cohort, not
                // on the plan — plan_data records the structure, the cohort records
                // the argument each ad makes.
                creatives={readinessCohort?.creatives || []}
                product={linkedProduct}
              />
            )}
            renderAdSet={(index) => <PlanAdSetsTab campaign={campaign} selectedIndex={index} hideRail />}
            renderAd={() => <CreativesTab campaign={campaign} hideNav />}
            renderReview={() => (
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
                onGoToForm={() => setViewedStep("creative")}
              />
            )}
            banner={generatingCreatives ? (
              <GeneratingBanner
                // Already on Ads: the button would go nowhere, so it drops out.
                onViewAds={resolvedStep === "creative" ? null : () => setViewedStep("creative")}
                onCancel={handleCancelGeneration}
              />
            ) : null}
          />
        </div>
      )}
      {/* Setup owns its own scrolling: the structure rail has to stay put while the pane
          beside it scrolls, which cannot happen if the whole tab scrolls as one block. */}
      <div
        ref={scrollRef}
        hidden={showBrief}
        className={`flex-1 px-3 ${
          activeTab === "report" ? "overflow-y-auto @min-[760px]:overflow-hidden"
            : activeTab === "setup" ? "min-h-0 overflow-hidden"
              : "overflow-y-auto"
        }`}
      >
        {/* Report tab — live campaigns only. The on-demand analysis as a memo:
            the read, the recommended moves, then the numbers as collapsed evidence. */}
        {activeTab === "report" && !isDraft && (
          <ReportTab
            campaignId={metaIdForFetch}
            health={readHealth}
            analyzedAt={health?.computed_at}
            readLoading={viewingHistory && historicalLoading}
            historicalAt={selectedAnalysisAt}
            onBackToLatest={() => setSelectedAnalysisId(null)}
            diagnoses={diagnoses}
            actions={actions}
            dismissed={dismissed}
            ledger={ledger}
            ledgerDismissed={ledgerDismissed}
            completed={completed}
            ledgerCompleted={ledgerCompleted}
            refreshing={healthRefreshing}
            onRefresh={refreshHealth}
            onLinkProduct={() => setLinkProductOpen(true)}
            report={report}
          />
        )}
        {/* !showBrief, not !isDraft: under planView `campaign` is the DB row, and Setup
            reads the live Meta shape. Before launch the plan is the truth, not Meta. */}
        {activeTab === "setup" && !showBrief && (
          <SetupTab
            campaignId={metaIdForFetch}
            campaign={campaign}
            onChanged={() => { mutateMetaCampaign(); refreshHealth(); }}
          />
        )}
        {activeTab === "campaign" && !isDraft && (
          <CampaignTabView
            campaign={campaign}
            datePreset={datePreset}
            activeView={activeView}
            onViewChange={setActiveView}
            accountStatus={accountStatus}
          />
        )}
      </div>
      {/* The way back to the plan this campaign was built from. The start/stop
          control that used to sit here has moved to the views it acts on — see
          PlanLinkFooter. */}
      {!showBrief && (
        <PlanLinkFooter
          statusLabel={campaign?.name}
          onViewPlan={plan?.id ? handleViewPlan : null}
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
