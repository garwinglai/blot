/**
 * Load the data the [CREATIVE PHASE] system-prompt block needs.
 *
 * Called by the chat route on every campaign-pinned turn — but the loader
 * short-circuits to null when the campaign has no plan or the plan isn't
 * in the chat-driven creative editor flow (status !== "approved" and
 * "creatives_approved"). That keeps the query cost on live-campaign turns
 * (where Blot is in analyst mode) at zero.
 *
 * Returns the creative-phase context, or null when not in the creative phase.
 * Caller passes the result straight through to runBlot as the `creativePhase`
 * arg, which feeds buildSimpleCreativePrompt.
 *
Shares the getAdAndAngleCounts helper so the system-prompt block and the
 * CreativeTab hero stay in sync on counts.
 */

import { findApplicableRules, rulesBySeverity } from "@/playbooks/compliancePolicy";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { getPhaseState, hasStartedCreativePhase } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { patchPhaseState } from "@/lib/ai/agents/blot/creativePhase/tools/sharedHelpers";
import { buildCreativePhaseContext, readCreativeOffer } from "@/lib/ai/agents/blot/creativePhase/buildCreativePhaseContext";
import { describeProvidedImages } from "@/lib/ai/agents/blot/creativePhase/vision/describeProvidedImages";
import { resolveAssetMedia } from "@/services/assets/resolveAssetUrls";
import { getPlanProduct, getPlanProductName, getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";
import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";

// Legacy plans (pre-wizard-collapse) sit in these statuses while in the
// creative editor. Post-collapse, plans stay "draft" until push — the creative
// phase is instead signalled by an initialized phase_state on the cohort draft
// (see the draft branch in loadCreativePhaseContext).
const CREATIVE_PHASE_STATUSES = new Set(["approved", "creatives_approved"]);

function summarisePlanForBlock(planData) {
  const data = planData || {};
  const { adCount, angleCount } = getAdAndAngleCounts(data);
  const product = getPlanProductName(data);
  const dailyBudget = (() => {
    const cents = data.daily_budget_cents ?? data.budget_cents;
    if (typeof cents === "number" && cents > 0) return `$${(cents / 100).toFixed(0)}/day`;
    return null;
  })();
  const audienceLabel =
    data.audiences?.[0]?.name ||
    data.audiences?.[0]?.label ||
    data.targeting?.summary ||
    null;
  // Signal facts the plan sized against — the creative phase reasons from these
  // when it DECIDES the angle count (the plan only commits the ad count). Pulled
  // from creative_capacity where proposePlanDocument persists them.
  const cap = data.creative_capacity || {};
  const signal = {
    clearsLearningPhase:
      typeof cap.clears_learning_phase === "boolean" ? cap.clears_learning_phase : null,
    projectedConversionsPerWeek:
      typeof cap.projected_conversions_per_week === "number" ? cap.projected_conversions_per_week : null,
    affordableCleanCells:
      typeof cap.affordable_clean_cells === "number" ? cap.affordable_clean_cells : null,
    projectedCpaCents:
      typeof cap.projected_cpa_cents === "number" ? cap.projected_cpa_cents : null,
  };
  return {
    adCount,
    anglesPlanned: angleCount,
    product,
    dailyBudget,
    audienceLabel,
    objective: data.objective || "SALES",
    // The confirmed offer — so the angle-proposal step KNOWS a promo is running
    // (it reaches ad-copy generation via ctx.plan.offer, but the proposal LLM
    // needs it too, else it proposes angles blind and the `offer` strategy stays
    // unusable). Curated to the buyer-facing message; null when full price.
    offer: readCreativeOffer(data.offer),
    signal,
  };
}

async function fetchProductImageCount(supabase, userId, planData) {
  // Product photos live in the ASSETS table (joined by product_id) — the
  // products image columns were dropped (migration 20260403). Always query the
  // assets table rather than the plan snapshot's frozen images[]: the snapshot
  // goes stale the moment the user adds an image mid-phase, and this count must
  // match what generation actually finds (resolveProductImages reads the same
  // table) so the "add a product image" resurface clears the instant they do.
  const planProduct = planData?.product || null;
  const productId =
    getPlanProduct(planData)?.product_id ||
    planProduct?.id ||
    planProduct?.productId ||
    null;
  if (!productId) return 0;
  const { count } = await supabase
    .from("assets")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .eq("product_id", productId);
  return count || 0;
}

async function fetchPlanAssetCount(supabase, userId, planData) {
  const ids = Array.isArray(planData?.asset_ids)
    ? planData.asset_ids.filter((id) => typeof id === "string" && id)
    : [];
  if (ids.length === 0) return 0;
  const { count } = await supabase
    .from("assets")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .in("id", ids);
  return count || 0;
}

/**
 * Resolve the user's shared images (live conversation set ∪ plan_data.asset_ids)
 * into a vision catalog Blot can actually reason about: per image, whether it's ad-ready, what it
 * depicts, etc. The chat runtime is text-only, so without this Blot only sees
 * URLs and can't match angles to images or detect an ad-ready creative.
 *
 * Incremental + cached: results live in phase_state.provided_images keyed by
 * asset_id, so each image is described by the vision pass exactly once per
 * creative phase. Returns the catalog with a freshly-resolved url attached.
 */
async function resolveProvidedImages({ supabase, userId, planId, planData, lockedState, sharedAssetIds = [] }) {
  // Union the LIVE shared-image set (every image shared in the conversation,
  // including mid-phase uploads) with the plan's frozen asset_ids snapshot.
  // The live set is the real source; plan_data is a fallback for older plans.
  const planAssetIds = Array.isArray(planData?.asset_ids) ? planData.asset_ids : [];
  const live = Array.isArray(sharedAssetIds) ? sharedAssetIds : [];
  const assetIds = Array.from(new Set([...live, ...planAssetIds]))
    .filter((id) => typeof id === "string" && id);
  if (assetIds.length === 0) return [];

  const phase = getPhaseState(lockedState);
  const cached = Array.isArray(phase.provided_images) ? phase.provided_images : [];
  const cachedById = new Map(cached.map((c) => [c.asset_id, c]));

  // Media (not just url) so describeProvidedImages can route videos away from
  // the image-only vision call instead of handing it an .mp4.
  const mediaById = await resolveAssetMedia(supabase, userId, assetIds);

  // Catalog only images we haven't seen yet — steady-state cost is zero.
  const undescribed = assetIds.filter((id) => !cachedById.has(id) && mediaById[id]);
  let catalog = cached.filter((c) => assetIds.includes(c.asset_id)); // drop removed
  if (undescribed.length > 0) {
    const fresh = await describeProvidedImages(
      undescribed.map((id) => ({ asset_id: id, ...mediaById[id] })),
    );
    catalog = [...catalog, ...fresh];
    // Best-effort cache write — a failure just means we describe again next
    // turn, never a hard error on the user's turn.
    await patchPhaseState(supabase, userId, planId, { provided_images: catalog }).catch((err) => {
      console.warn("[creativePhase:context] provided_images cache write failed:", err?.message);
    });
  }

  // URLs aren't persisted (they can rotate); asset_id is the durable key.
  return catalog.map((c) => ({ ...c, url: mediaById[c.asset_id]?.url || null }));
}

async function fetchTotalAssetCount(supabase, userId) {
  const { count } = await supabase
    .from("assets")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId);
  return count || 0;
}

/**
 * Pull the most recent N past-learnings rows for this product. Aggregates
 * winning + losing angles so Blot can reference "the [X] angle outperformed
 * by Y% last time" without having to call a tool for it.
 *
 * Returns null when the product has never been advertised before, OR when
 * the plan has no resolvable product_id — the creative block then shows
 * "fresh test, no prior learnings" rather than silently omitting the bullet.
 */
async function fetchPastLearnings(supabase, userId, planData) {
  const planProduct = planData?.product || null;
  const productId =
    planProduct?.id ||
    planProduct?.productId ||
    planProduct?.shopify_product_id ||
    null;
  if (!productId) return null;
  const { data } = await supabase
    .from("product_learnings")
    .select("winning_angles, losing_angles, actual_metrics, created_at, blot_assessment")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .in("blot_assessment", ["complete", "complete_early_stop"])
    .order("created_at", { ascending: false })
    .limit(5);
  if (!Array.isArray(data) || data.length === 0) return null;

  const winningAngles = Array.from(
    new Set(data.flatMap((r) => r.winning_angles || []).filter(Boolean)),
  );
  const losingAngles = Array.from(
    new Set(data.flatMap((r) => r.losing_angles || []).filter(Boolean)),
  );
  const latest = data[0] || null;
  return {
    campaignCount: data.length,
    winningAngles,
    losingAngles,
    latestCpaCents: latest?.actual_metrics?.cpa_cents || null,
    latestRoas: latest?.actual_metrics?.roas || null,
    latestRunDate: latest?.created_at || null,
  };
}

/**
 * Resolve the compliance rule digest for the brand's industry. Returns a
 * small set of rule titles + severity so Blot knows what to flag inline
 * when proposing hooks/headlines. Full rule details stay in the playbook
 * — the block just carries enough to trigger a "hey, that claim is risky
 * for this category" pause.
 */
function buildComplianceDigest(brandKit) {
  if (!brandKit?.industry) return null;
  const industry = getIndustryByLabel(brandKit.industry);
  const industryId = industry?.id || null;
  if (!industryId) return null;
  const rules = findApplicableRules({ industryId });
  if (!rules || rules.length === 0) return null;
  const critical = rulesBySeverity(rules, "critical").slice(0, 8);
  const warning = rulesBySeverity(rules, "warning").slice(0, 6);
  return {
    industryId,
    industryLabel: brandKit.industry,
    critical: critical.map((r) => ({ id: r.id, title: r.policy_title })),
    warning: warning.map((r) => ({ id: r.id, title: r.policy_title })),
  };
}

/**
 * Per-box view of which seeded boxes have one of the user's images bound to
 * them (set at angle lock via confirm_creative_plan). Joins the box's
 * provided_image.asset_id back to the vision catalog for the live url +
 * description so BUILDING knows, as a hard fact, which ad has a user image,
 * whether it's ad-ready, and the url to pass to generate_creative. Only
 * surfaces not-yet-complete boxes — the actionable ones.
 */
function buildBoxProvidedImages(creatives, providedImages) {
  const byId = new Map((providedImages || []).map((p) => [p.asset_id, p]));
  return (Array.isArray(creatives) ? creatives : [])
    .filter((c) => c?.provided_image?.asset_id && c.status !== "complete")
    .map((c) => {
      const v = byId.get(c.provided_image.asset_id) || {};
      return {
        ad_index: c.ad_index,
        ad_ready: c.provided_image.ad_ready === true,
        background: v.background || null,
        depicts: v.depicts || null,
        leads_with: v.leads_with || null,
        url: v.url || null,
      };
    });
}

/**
 * Ordered build plan: every box by ad_index with its angle + status, plus the
 * next box to build (lowest-index non-complete). Boxes are seeded contiguous
 * per angle, so ad_index order == "finish angle 1's ads, then angle 2's". This
 * drives the BUILD ORDER block so Blot fills boxes in sequence instead of
 * jumping to a later angle while an earlier angle still has an empty ad.
 */
function buildBoxPlan(creatives) {
  const rows = (Array.isArray(creatives) ? creatives : [])
    .slice()
    .sort((a, b) => (a?.ad_index ?? 0) - (b?.ad_index ?? 0))
    .map((c) => ({
      ad_index: c?.ad_index ?? 0,
      angle_label: c?.angle?.label || null,
      status: deriveStatus(c),
    }));
  const next = rows.find((r) => r.status !== "complete") || null;
  return { rows, nextAdIndex: next ? next.ad_index : null };
}

function summariseCohortRow(data) {
  const creatives = Array.isArray(data?.creatives) ? data.creatives : [];
  const total = creatives.length;
  const complete = creatives.filter((c) => c?.status === "complete").length;
  const inProgress = creatives.filter((c) => c?.status === "in_progress").length;
  const empty = creatives.filter((c) => !c?.status || c.status === "empty").length;
  return {
    cohortState: { total, complete, inProgress, empty },
    phaseState: getPhaseState(data?.locked_state),
  };
}

async function fetchCohortRow(supabase, userId, planId) {
  const { data } = await supabase
    .from("creative_cohort_drafts")
    .select("creatives, locked_state")
    .eq("plan_id", planId)
    .eq("user_id", userId)
    .maybeSingle();
  return data || null;
}

/**
 * @param {Object} params
 * @param {import("@supabase/supabase-js").SupabaseClient} params.supabase
 * @param {string} params.userId
 * @param {string} params.campaignId — campaigns.id (entity row UUID)
 * @param {Object} [params.brandKit] — for compliance digest resolution
 * @param {number|null} [params.activeAdIndex] — from pageContext, scopes chat to one ad
 * @returns {Promise<Object|null>} creativePhase arg shape, or null when not applicable
 */
export async function loadCreativePhaseContext({ supabase, userId, campaignId, brandKit = null, activeAdIndex = null, sharedAssetIds = [] }) {
  if (!supabase || !userId || !campaignId) return null;

  // Pull the latest plan for this campaign entity. Drafts return null
  // (loader bails); approved+ in creative-phase statuses proceed.
  const { data: plan } = await supabase
    .from("campaign_plans")
    .select("id, status, plan_data")
    .eq("campaign_entity_id", campaignId)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!plan || plan.status === "pushed") return null;

  // Gate: legacy creative-phase statuses proceed directly. For a draft plan
  // (wizard collapse — status stays "draft" until push), the creative phase is
  // active only once it's been started — signalled by an initialized
  // phase_state on the cohort draft. We fetch the cohort row up front so this
  // gate is one query, and reuse it in the fan-out below (no double-fetch).
  const cohortRow = await fetchCohortRow(supabase, userId, plan.id).catch(() => null);
  const inCreativePhase =
    CREATIVE_PHASE_STATUSES.has(plan.status) ||
    hasStartedCreativePhase(cohortRow?.locked_state);
  if (!inCreativePhase) return null;

  // Fan out the data fetches in parallel — independent reads, each scoped
  // to user_id so RLS still gates. anchorsResult pulls voice_anchors + gaps
  // from buildCreativePhaseContext so angle proposals are grounded in real
  // brand signal (brand voice examples, scraped page excerpts, past winners,
  // product description, optionally reviews when populated). Without this,
  // Phase 2 angle proposals run on LLM general knowledge alone.
  const cohortAndPhase = summariseCohortRow(cohortRow);
  const [
    productImageCount,
    planAssetCount,
    totalAssetCount,
    pastLearnings,
    anchorsResult,
    providedImages,
  ] = await Promise.all([
    fetchProductImageCount(supabase, userId, plan.plan_data).catch(() => 0),
    fetchPlanAssetCount(supabase, userId, plan.plan_data).catch(() => 0),
    fetchTotalAssetCount(supabase, userId).catch(() => 0),
    fetchPastLearnings(supabase, userId, plan.plan_data).catch(() => null),
    buildCreativePhaseContext({
      supabase,
      userId,
      brandKit,
      plan,
      product: getPlanProductForCreative(plan.plan_data),
      proposed: null,
    })
      .then((ctx) => ({ voiceAnchors: ctx?.voice_anchors || [], gaps: ctx?.gaps || [] }))
      .catch((err) => {
        console.warn("[creativePhase:context] buildCreativePhaseContext failed:", err?.message);
        return { voiceAnchors: [], gaps: [] };
      }),
    resolveProvidedImages({
      supabase,
      userId,
      planId: plan.id,
      planData: plan.plan_data,
      lockedState: cohortRow?.locked_state,
      sharedAssetIds,
    }).catch((err) => {
      console.warn("[creativePhase:context] resolveProvidedImages failed:", err?.message);
      return [];
    }),
  ]);

  const out = {
    planId: plan.id,
    planStatus: plan.status,
    planSummary: summarisePlanForBlock(plan.plan_data),
    cohortState: cohortAndPhase.cohortState,
    phaseState: cohortAndPhase.phaseState,
    activeAdIndex: typeof activeAdIndex === "number" ? activeAdIndex : null,
    planAssetCount,
    productImageCount,
    totalAssetCount,
    pastLearnings,
    providedImages,
    boxPlan: buildBoxPlan(cohortRow?.creatives),
    boxProvidedImages: buildBoxProvidedImages(cohortRow?.creatives, providedImages),
    compliance: buildComplianceDigest(brandKit),
    voiceAnchors: anchorsResult.voiceAnchors,
    anchorGaps: anchorsResult.gaps,
  };
  console.log("[creativePhase:context]", {
    plan_id: out.planId,
    plan_status: out.planStatus,
    phase_status: out.phaseState?.status || null,
    active_ad_index: out.activeAdIndex,
    cohort: out.cohortState,
    asset_counts: { plan: planAssetCount, product: productImageCount, total: totalAssetCount },
    provided_images: providedImages.map((p) => ({ id: p.asset_id, ad_ready: p.ad_ready, kind: p.image_kind })),
    past_learnings_count: pastLearnings?.campaignCount || 0,
    compliance_rules: (out.compliance?.critical?.length || 0) + (out.compliance?.warning?.length || 0),
    anchor_types: out.voiceAnchors.map((a) => a.type),
    anchor_gaps: out.anchorGaps,
  });
  return out;
}
