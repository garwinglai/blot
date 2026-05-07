"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useMetaCampaign, useCampaignHealth, useProducts } from "@/hooks";
import { useCampaigns, useCampaignPlan, useOverviewSynthesis } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { usePlanDashboardData, useCreatives } from "@/hooks/plan";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { getIndustryByLabel, resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";
import CampaignHeader from "./CampaignHeader";
import CampaignTabs from "./CampaignTabs";
import { CampaignTab } from "./CampaignTab";
import CampaignTabView from "./CampaignTabView";
import PlanTab from "./PlanTab";
import CreativesTab, { useCreativesReadiness } from "./CreativesTab";
import DraftOverviewTab from "./DraftOverviewTab";
import WizardFooter from "./PlanBriefView/WizardFooter";
import { CampaignLoadingState, CampaignErrorState } from "./CampaignDetailPageStates";
import { resolveCampaignFetchTarget } from "@/lib/ads/business/resolveCampaignFetchTarget";

const VALID_TABS = ["overview", "campaign", "plan"];
const VALID_VIEWS = ["campaign", "adsets", "ads", "assets"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const [datePreset, setDatePreset] = useState("maximum");
  const [scrolled, setScrolled] = useState(false);
  const scrollRef = useRef(null);

  // Resolve UUID → meta_campaign_id for live Meta fetches. See
  // resolveCampaignFetchTarget for the gate logic + rationale.
  const { campaigns: dbCampaigns, isLoading: dbLoading, isValidating: dbValidating, mutate: refreshDbCampaigns } = useCampaigns();
  const isUuid = typeof campaignId === "string" && UUID_RE.test(campaignId);
  const dbRecord = useMemo(
    () => (isUuid ? dbCampaigns.find((c) => c.id === campaignId) || null : null),
    [isUuid, dbCampaigns, campaignId],
  );

  // When the panel opens for a UUID that isn't in our cached campaigns list
  // (the common case for a freshly-created campaign just clicked from chat),
  // force a revalidation so we don't flash "Failed to load" while SWR is
  // still working with stale data. Run once per campaignId.
  const refreshedForRef = useRef(null);
  useEffect(() => {
    if (!isUuid) return;
    if (refreshedForRef.current === campaignId) return;
    if (dbLoading) return;
    if (dbRecord) return;
    refreshedForRef.current = campaignId;
    refreshDbCampaigns();
  }, [isUuid, campaignId, dbLoading, dbRecord, refreshDbCampaigns]);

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
  // Treat "still revalidating" as loading even after isLoading flips false —
  // SWR can have stale cached data while a fresh fetch is in flight, and
  // showing the cache-driven "not found" state during that window flickers
  // an error before the new data lands.
  const dbBusy = dbLoading || dbValidating;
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

  // Creatives readiness: every ad set must have ≥1 assigned image before
  // the wizard advances from the "creative" step to the "launch" step.
  const { generatedAds: assignedAds } = useCreatives(isDraft && plan?.id ? plan.id : null);
  const adSetsForReadiness = useMemo(
    () => getCampaignsFromPlan(plan?.plan_data || null).flatMap((c) => c.ad_sets || []),
    [plan?.plan_data],
  );
  const { ready: creativesReady, missing: missingAdSets } = useCreativesReadiness({
    adSets: adSetsForReadiness, generatedAds: assignedAds,
  });
  // The Plan tab swaps to CreativesTab once approved (and not yet pushed).
  const showCreativesView = isDraft && plan?.status === "approved";

  const complianceBlocksPush = useMemo(() => {
    const industryLabel = brandKit?.business?.industry || null;
    const industry = getIndustryByLabel(industryLabel);
    const categories = resolveMetaSpecialCategories(industryLabel, plan?.plan_data?.sub_niche || null);
    const hasRestricted = (industry?.restrictedFlags?.length || 0) > 0;
    const requiresAck = !industry || categories.length > 0 || hasRestricted;
    return requiresAck && !complianceAck;
  }, [brandKit?.business?.industry, plan?.plan_data?.sub_niche, complianceAck]);

  async function handleApprove() {
    if (!plan?.id) return;
    setActionError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${plan.id}/approve`, { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed to approve plan (${res.status}).`);
      await mutatePlan();
    } catch (err) {
      setActionError(err?.message || "Failed to approve plan.");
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
    setBusy(true);
    try {
      const res = await fetch(`/api/plans/${plan.id}/push`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmed }),
      });
      const data = await res.json().catch(() => ({}));
      if (data?.blocked) {
        setPushBlocked(normalizeBlocker(data.blockers?.[0], data.blocked));
        setPushWarning(null);
      } else if (data?.requires_confirm) {
        setPushWarning(normalizeBlocker(data.warnings?.[0]));
      } else if (!res.ok) {
        throw new Error(data?.error || `Failed to push to Meta (${res.status}).`);
      } else {
        setPushWarning(null);
        setPushSuccess({
          campaignsCreated: data.campaigns_created || 0,
          adSetsCreated: data.ad_sets_created || 0,
          adsCreated: data.ads_created || 0,
          metaCampaignId: data.meta_campaign_id || null,
          creativeWarnings: data.creative_warnings || [],
        });
        await mutatePlan();
      }
    } catch (err) {
      setActionError(err?.message || "Failed to push to Meta.");
    } finally {
      setBusy(false);
    }
  }

  const showWizardFooter = activeTab === "plan" && isDraft && !!plan;
  const showComplianceAck = complianceBlocksPush && plan?.status === "approved";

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

  // Sync tab + view to URL so refresh / share-link survives. Mirrors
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
    window.history.replaceState(null, "", url.toString());
  }, [activeTab, activeView]);

  // Drafts hide the tab row entirely — the WizardFooter drives progression
  // (Plan → Creatives → Launch), so force the plan tab so PlanTab renders
  // and the wizard footer is visible.
  useEffect(() => {
    if (isDraft && activeTab !== "plan") setActiveTab("plan");
  }, [isDraft, activeTab]);

  if (isLoading) {
    return (
      <div className="py-12 text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Loading campaign...</p>
      </div>
    );
  }

  if (error || !campaign) {
    return (
      <div className="py-12 text-center">
        <p className="text-red-600 mb-2">Failed to load campaign</p>
        <p className="text-sm text-slate">{error || `Campaign ${campaignId} not found`}</p>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full min-h-0 pt-4">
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
      <div ref={scrollRef} className="flex-1 overflow-y-auto pt-6 pb-10 px-6 lg:px-10">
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
          showCreativesView ? (
            <CreativesTab campaign={campaign} />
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
          onPush={handlePush}
          busy={busy}
          error={actionError}
          blocked={pushBlocked}
          warning={pushWarning}
          success={pushSuccess}
          creativesReady={creativesReady}
          missingAdSets={missingAdSets}
        />
      )}
    </div>
  );
}
