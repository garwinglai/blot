"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMetaCampaign, useCampaignHealth, useProducts } from "@/hooks";
import { useCampaign, useCampaignPlan, useOverviewSynthesis } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData } from "@/hooks/plan";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { resolveListFromPlan } from "@/lib/audiences/resolveListFromPlan";
import { getIndustryByLabel, resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";
import CampaignHeader from "./CampaignHeader";
import CampaignTabs from "./CampaignTabs";
import { CampaignTab } from "./CampaignTab";
import CampaignTabView from "./CampaignTabView";
import PlanTab from "./PlanTab";
import CreativesTab, { useCreativesReadiness } from "./CreativesTab";
import DraftOverviewTab from "./DraftOverviewTab";
import WizardFooter from "./PlanBriefView/WizardFooter";
import { useLaunchChecks } from "@/hooks/launch/useLaunchChecks";
import LaunchReviewView from "./LaunchReviewView";
import LaunchProgressModal from "./LaunchProgressModal";
import { INITIAL_STAGES, applyStage, successStages, consumeLaunchStream } from "./LaunchProgressModal/launchSteps";
import { CampaignLoadingState, CampaignErrorState } from "./CampaignDetailPageStates";
import { resolveCampaignFetchTarget } from "@/lib/ads/business/resolveCampaignFetchTarget";

const VALID_TABS = ["overview", "campaign", "plan"];
const VALID_VIEWS = ["campaign", "adsets", "ads", "assets"];
const VALID_STEPS = ["plan", "creative", "launch"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Furthest wizard step the user has unlocked. Mirrors the same function in
// WizardFooter — kept duplicated to avoid forcing the footer to import from
// the parent.
function furthestUnlockedStepIdx(status) {
  if (status === "draft") return 0;
  if (status === "approved") return 1;
  if (status === "creatives_approved" || status === "pushed") return 2;
  return 0;
}

function defaultViewedStep(status) {
  return VALID_STEPS[furthestUnlockedStepIdx(status)] || "plan";
}

function normalizeBlocker(blocker, fallbackBlocked) {
  if (blocker && typeof blocker === "object") {
    return {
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

export default function CampaignDetailContent({ campaignId }) {
  const searchParams = useSearchParams();

  const [activeTab, setActiveTab] = useState(() => {
    const t = searchParams?.get("tab");
    return VALID_TABS.includes(t) ? t : "overview";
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
  const { campaign: dbRecord, isLoading: dbLoading, isValidating: dbValidating } = useCampaign(campaignId);

  const { metaIdForFetch, isDraft } = useMemo(
    () => resolveCampaignFetchTarget(campaignId, dbRecord),
    [campaignId, dbRecord],
  );

  const { campaign: metaCampaign, isLoading: metaLoading, error: metaError } = useMetaCampaign(metaIdForFetch);
  const { health, diagnoses, actions, mutate: refreshHealth } = useCampaignHealth(metaIdForFetch);

  const campaign = isDraft ? dbRecord : metaCampaign;
  // Loading: drafts wait on dbCampaigns; pushed-via-UUID waits on BOTH the
  // db lookup (to resolve the Meta ID) and the Meta fetch itself; pushed-via-
  // Meta-ID just waits on Meta.
  // Treat "still revalidating" as loading ONLY when we don't yet have the
  // record — otherwise we'd flash the full-panel spinner every time SWR
  // background-refetches /api/campaigns (e.g. on window focus after a macOS
  // Space switch), wiping PlanBriefV5 off-screen until the fetch lands.
  const dbBusy = dbLoading || (dbValidating && !dbRecord);
  const isLoading = isDraft
    ? dbBusy
    : (isUuid ? dbBusy || metaLoading : metaLoading);
  const error = isDraft ? null : metaError;

  // Hoisted so the Reanalyze control can live in the tab row. SWR dedupes by
  // key, so OverviewTab calling these hooks again is free (shared cache).
  // Synthesis only fetches when a plan exists — preserves cost gate. Drafts
  // skip synthesis entirely (it operates on Meta insights).
  const { plan, isLoading: isPlanLoading, mutate: mutatePlan } = useCampaignPlan(campaign?.id);
  const synthesis = useOverviewSynthesis(!isDraft && plan ? campaign?.id : null);
  // Phase 6: pre-launch hard-gate state. Drives the launch button disable
  // on WizardFooter when Meta account / page / funding source aren't ready.
  // Only fires once the plan reaches creatives_approved (and not after push).
  const launchChecksPlanId =
    plan?.status === "creatives_approved" && plan?.id ? plan.id : null;
  const { allHardGatesPassed } = useLaunchChecks(launchChecksPlanId);
  const hardGateBlocked = !!launchChecksPlanId && allHardGatesPassed === false;
  const { brandKit } = useBrandKit();
  const { products } = useProducts();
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

  // Creatives readiness — chat-driven model: every cohort row must reach
  // "complete" status before approve-creatives unlocks. Generated_ads only
  // exist post-bridge (at approve-creatives time) so we read directly from
  // creative_cohort_drafts.
  const { draft: readinessCohort } = useCohortDraft(
    isDraft && plan?.id ? plan.id : null,
  );
  const {
    ready: creativesReady,
    missing: missingAdSets,
    complete_count: creativesCompleteCount,
    total: creativesTotal,
  } = useCreativesReadiness({
    cohortCreatives: readinessCohort?.creatives || [],
  });

  // viewedStep drives which body the panel renders (Plan / Creatives /
  // Launch). It's independent of plan.status — the user can click backward to
  // any unlocked step. unlockedIdx is the cap; the auto-rewind effect below
  // snaps viewedStep down if a chat edit demotes status while the user is
  // ahead of their new ceiling.
  const unlockedIdx = furthestUnlockedStepIdx(plan?.status);
  const resolvedStep = viewedStep || defaultViewedStep(plan?.status);

  // Pre-launch audience check fires only when the user has unlocked Launch
  // and is on it. The list cache is SWR-shared but gating keeps the call off
  // earlier surfaces.
  const wantsAudienceCheck =
    isDraft && !!plan && plan?.status === "creatives_approved";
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

  async function handleApprove() {
    if (!plan?.id) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${plan.id}/approve`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed to approve plan (${res.status}).`);
      // Seed the cache with the returned plan (status now approved) before
      // advancing, so the auto-rewind effect doesn't bounce the step back.
      if (data?.plan) await mutatePlan({ plan: data.plan }, { revalidate: false });
      else await mutatePlan();
      // Auto-advance the user into the Creatives step.
      setViewedStep("creative");
      // First-time approves: initialize phase_state on cohort_drafts via the
      // creative-phase-start route, then dispatch the directive text it
      // returns through the standard chat orchestration. The route computes
      // asset reconciliation deterministically so Blot's first response
      // references real numbers instead of generic copy. Re-approves skip
      // the kickoff so chat doesn't see repeat openers.
      if (data?.is_first_approve && typeof window !== "undefined") {
        console.log("[creativePhase:client] is_first_approve, calling /api/blot/creative-phase/start", { plan_id: plan.id });
        try {
          const startRes = await fetch("/api/blot/creative-phase/start", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ plan_id: plan.id }),
          });
          const startData = await startRes.json().catch(() => ({}));
          console.log("[creativePhase:client] start response", {
            status: startRes.status,
            ok: startData?.ok,
            has_directive: !!startData?.directive,
            directive_preview: (startData?.directive || "").slice(0, 120),
            reconciliation: startData?.reconciliation,
          });
          const directive = startData?.directive || "Let's build the ads.";
          window.dispatchEvent(
            new CustomEvent("blot:auto-send", { detail: { text: directive } }),
          );
          console.log("[creativePhase:client] dispatched blot:auto-send");
        } catch (e) {
          console.warn("[creativePhase:client] start fetch threw, falling back", e?.message);
          window.dispatchEvent(
            new CustomEvent("blot:auto-send", { detail: { text: "Let's build the ads." } }),
          );
        }
      } else if (typeof window !== "undefined") {
        console.log("[creativePhase:client] re-approve (is_first_approve=false) — skipping creative phase start");
      }
    } catch (err) {
      setActionError(err?.message || "Failed to approve plan.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApproveCreatives() {
    if (!plan?.id) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${plan.id}/approve-creatives`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed to approve creatives (${res.status}).`);
      // Seed the cache with the returned plan (status now creatives_approved)
      // BEFORE advancing. A bare refetch races the auto-rewind effect: if the
      // new status isn't in `plan` yet when viewedStep flips to "launch",
      // unlockedIdx is still 1 and the rewind snaps the user back to creative.
      if (data?.plan) await mutatePlan({ plan: data.plan }, { revalidate: false });
      else await mutatePlan();
      setViewedStep("launch");
    } catch (err) {
      setActionError(err?.message || "Failed to approve creatives.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePush() {
    if (!plan?.id) return;
    setActionError(null);
    setPushBlocked(null);
    if (complianceBlocksPush) {
      setPushBlocked(normalizeBlocker("Acknowledge the special category notice before launching."));
      return;
    }
    // If a warning is already on screen, this click is the user's explicit
    // confirmation — send `confirmed: true` so the server skips the soft-warn
    // gate and pushes for real.
    const confirmed = !!pushWarning;
    // Open the modal in its running state. The fast gates (auth, checks,
    // warnings) come back as JSON; the real Meta push streams SSE so the
    // checklist tracks actual server progress.
    setLaunchError(null);
    setLaunchStages(INITIAL_STAGES);
    setLaunchPhase("running");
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
      if (data?.blocked) {
        // Hard blocker — close the modal and let the Launch tab gates surface it.
        setPushBlocked(normalizeBlocker(data.blockers?.[0], data.blocked));
        setPushWarning(null);
        setLaunchModalOpen(false);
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
  }

  const showWizardFooter = activeTab === "plan" && isDraft && !!plan;
  const showComplianceAck = complianceBlocksPush && plan?.status === "approved";

  // Auto-rewind: when SWR refetches after a chat edit (or creative change in
  // another tab) and status demotes the plan, snap viewedStep down so the
  // user doesn't sit on a now-locked step. The footer's button label flips
  // independently via the same status — that's the user's signal.
  useEffect(() => {
    if (viewedStep == null) return;
    const idx = VALID_STEPS.indexOf(viewedStep);
    if (idx > unlockedIdx) {
      setViewedStep(VALID_STEPS[unlockedIdx] || "plan");
    }
  }, [unlockedIdx, viewedStep]);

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
    if (activeTab === "overview") {
      url.searchParams.delete("tab");
      url.searchParams.delete("view");
    } else {
      url.searchParams.set("tab", activeTab);
      if (activeTab === "campaign") {
        url.searchParams.set("view", activeView);
      } else {
        url.searchParams.delete("view");
      }
    }
    if (isDraft && viewedStep) {
      url.searchParams.set("step", viewedStep);
    } else {
      url.searchParams.delete("step");
    }
    window.history.replaceState(null, "", url.toString());
  }, [activeTab, activeView, viewedStep, isDraft]);

  // Drafts hide the tab row entirely — the WizardFooter drives progression
  // (Plan → Creatives → Launch), so force the plan tab so PlanTab renders
  // and the wizard footer is visible.
  useEffect(() => {
    if (isDraft && activeTab !== "plan") setActiveTab("plan");
  }, [isDraft, activeTab]);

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
      errorMessage={launchError}
      busy={busy}
      onConfirm={handlePush}
      onRetry={handlePush}
      onClose={() => setLaunchModalOpen(false)}
    />
  );

  if (isLoading) {
    return (
      <div className="py-12 text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Loading campaign...</p>
        {launchModal}
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="py-12 text-center">
        <p className="text-red-600 mb-2">Failed to load campaign</p>
        <p className="text-sm text-slate">{error || `Campaign ${campaignId} not found`}</p>
        {launchModal}
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0">
      <div
        className={`sticky top-0 bg-paper/70 z-10 px-6 lg:px-10 transition-shadow duration-200 ${
          scrolled
            ? "shadow-[0_2px_8px_-2px_rgba(15,23,42,0.06)]"
            : "shadow-[0_1px_2px_-1px_rgba(15,23,42,0.03)]"
        }`}
      >
        <CampaignHeader campaign={campaign} vm={headerVm} />
        {!isDraft && (
          <CampaignTabs
            activeTab={activeTab}
            onTabChange={setActiveTab}
            datePreset={datePreset}
            onDatePresetChange={setDatePreset}
            showReanalyze={!!plan}
            lastAnalyzedAt={synthesis.lastAnalyzedAt || plan?.last_analyzed_at}
            onReanalyze={synthesis.refresh}
            isRefreshing={synthesis.isRefreshing}
            draftMode={false}
          />
        )}
      </div>
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 lg:px-10">
        {activeTab === "overview" && (
          isDraft ? (
            <DraftOverviewTab campaign={campaign} onSwitchToPlan={() => setActiveTab("plan")} />
          ) : (
            <CampaignTab
              campaign={campaign}
              datePreset={datePreset}
              health={health}
              diagnoses={diagnoses}
              actions={actions}
              onActionStatusChange={refreshHealth}
              scrollContainerRef={scrollRef}
            />
          )
        )}
        {activeTab === "campaign" && !isDraft && (
          <CampaignTabView
            campaign={campaign}
            datePreset={datePreset}
            activeView={activeView}
            onViewChange={setActiveView}
          />
        )}
        {activeTab === "plan" && (
          isDraft ? (
            resolvedStep === "launch" ? (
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
              />
            ) : resolvedStep === "creative" ? (
              <CreativesTab campaign={campaign} />
            ) : (
              <PlanTab
                campaign={campaign}
                isDraft={isDraft}
                showComplianceAck={showComplianceAck}
                onComplianceAck={() => setComplianceAck(true)}
              />
            )
          ) : (
            <PlanTab
              campaign={campaign}
              isDraft={isDraft}
              showComplianceAck={showComplianceAck}
              onComplianceAck={() => setComplianceAck(true)}
            />
          )
        )}
      </div>
      {showWizardFooter && (
        <WizardFooter
          status={plan.status || "draft"}
          onApprove={handleApprove}
          onApproveCreatives={handleApproveCreatives}
          onPush={handlePush}
          busy={busy}
          warning={pushWarning}
          success={pushSuccess}
          creativesReady={creativesReady}
          viewedStep={resolvedStep}
          onStepClick={setViewedStep}
          hardGateBlocked={hardGateBlocked}
        />
      )}
      {launchModal}
    </div>
  );
}
