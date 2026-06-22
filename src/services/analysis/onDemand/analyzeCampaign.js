/**
 * Campaign analyzer — orchestrator (the one analysis brain). See BLOT-ANALYSIS-DESIGN.md.
 *
 * Both surfaces call this: on-demand (Report tab "Reanalyze" + chat) and the daily
 * cron. It runs the three-step pipeline and writes into the EXISTING persistence
 * tables (campaign_health_scores, diagnosis_results, lifecycle_actions) so the
 * Report tab (useCampaignHealth), the approve/deny + execute-on-Meta path
 * (PATCH /api/lifecycle-actions), cross-session chat continuity, and notifications
 * all work for free. No schema change.
 *
 * Pipeline:  fetch (live Meta) → gatherFacts (deterministic) → reason (1 LLM)
 *            → guard (resolve refs, drop unsafe/incoherent) → persist.
 */

import { fetchFreshCampaignData } from "@/services/analysis/fetchFreshData";
import { gatherFacts } from "./gatherFacts";
import { reason } from "./reason";
import { guardRecommendations } from "./guard";
import { upsertDiagnoses } from "@/services/analysis/upsertRows";
import { upsertLifecycleResults } from "@/services/analysis/lifecycleUpsert";
import { funnelEstimator } from "@/lib/ai/agents/strategist/funnelEstimator";
import { profileForObjective } from "./objectiveProfiles";

// Objective profile key → Meta optimization event (context for the estimator).
const OPT_EVENT = {
  sales: "PURCHASE",
  leads: "LEAD",
  traffic: "LINK_CLICKS",
  engagement: "POST_ENGAGEMENT",
  awareness: "REACH",
  app: "APP_INSTALLS",
};

/**
 * @param {object} args
 * @param {object} args.adminClient   - Supabase admin client (RLS bypass, matches cron writers)
 * @param {string} args.userId
 * @param {string} args.accessToken   - Meta access token
 * @param {string} args.metaCampaignId
 * @param {object} [args.campaign]     - campaigns row { id, name, product_id } if already resolved
 * @returns {Promise<{ ok, campaign_id, campaign_entity_id, headline, summary, composite_health, status, error? }>}
 */
export async function analyzeCampaign({ adminClient, userId, accessToken, metaCampaignId, campaign = null }) {
  // 1. Resolve the campaign entity (UUID for the report link) + business context.
  const entity = campaign || (await resolveCampaign(adminClient, userId, metaCampaignId));
  const business = await resolveBusinessContext(adminClient, userId, entity);

  // 2. Live Meta fetch. The canonical verdict reads a RECENT window (last 14 days —
  //    how the campaign is doing NOW, the way Meta judges), and widens to lifetime when
  //    14 days is too thin to read. Revert to the all-time read with ANALYSIS_LIFETIME_VERDICT=1.
  const recentVerdict = process.env.ANALYSIS_LIFETIME_VERDICT !== "1";
  let fresh = await fetchFreshCampaignData(accessToken, metaCampaignId, recentVerdict ? { window: "last_14d" } : {});
  if (!fresh) {
    return fail(entity, metaCampaignId, "Could not reach Meta for this campaign.");
  }
  // Segment breakdowns (placement / age / gender / device) from the daily sync — read
  // the table we already have (window-independent), no extra Meta call. Reused on widen.
  const breakdowns = await fetchCampaignBreakdowns(adminClient, userId, metaCampaignId);
  fresh.breakdowns = breakdowns;

  // 3. Product-specific CTR/CVR benchmark (funnel estimator) for the funnel.
  const objective = fresh.campaignDetail?.objective || null;
  const industryBenchmark = await resolveProductBenchmark({
    context: business.context,
    campaignDetail: fresh.campaignDetail,
    metaObjective: objective,
    isoDate: new Date().toISOString().slice(0, 10),
  });
  const ctx = { ...business.context, industry_benchmark: industryBenchmark };

  // 4. gatherFacts — the deterministic hierarchical fact sheet. Widen the window to
  //    lifetime when the recent read is too thin to judge.
  let facts = gatherFacts(fresh, ctx);
  if (recentVerdict && (facts.status === "no_data" || facts.status === "data_insufficient")) {
    const wide = await fetchFreshCampaignData(accessToken, metaCampaignId);
    if (wide) {
      wide.breakdowns = breakdowns;
      fresh = wide;
      facts = gatherFacts(fresh, ctx);
    }
  }
  if (facts.status === "no_data") {
    return fail(entity, metaCampaignId, "No performance data yet for this campaign.");
  }

  // 5. reason — the single LLM call (verdict + ranked recommendations).
  const priorResults = await fetchPriorResults(adminClient, userId, entity?.product_id);
  const result = await reason(facts, {
    campaignName: entity?.name || "this campaign",
    objective,
    businessContextNote: business.note,
    product: business.product,
    priorResults,
  });
  const analysis = result.ok ? result.analysis : fallbackAnalysis(facts);

  // Platform findings — things the OWNER must fix on Blot (not on Meta), computed
  // deterministically so they always surface. Right now: "link your product" when
  // a revenue campaign has no margin and we can't confirm profit. Each carries a
  // platform_cta the Report renders as a navigation button, not a Meta action.
  const platform = buildPlatformFindings(facts, entity);

  // A critical operational issue (rejected, delivery stopped) is a hard fact —
  // the verdict is critical no matter what the model returned.
  const operational = facts.operational || [];
  const compositeHealth = operational.some((o) => o.severity === "critical")
    ? "critical"
    : analysis.composite_health || "unknown";

  // 6. guard — resolve target refs to real Meta ids, drop unsafe/incoherent recs.
  const actions = guardRecommendations(analysis.recommendations, facts, metaCampaignId);

  // 7. Persist (pre-expire stale rows; append a fresh health row). Operational +
  //    platform findings are merged in deterministically so a budget-stopped or
  //    pixel-not-firing alert can never be dropped by the model.
  await expireStaleOnDemand(adminClient, userId, metaCampaignId);
  await insertHealthScore(adminClient, userId, metaCampaignId, toHealthScore(facts, analysis, compositeHealth));
  await upsertDiagnoses(adminClient, userId, metaCampaignId, toDiagnoses(operational, platform));
  if (actions.length) {
    await upsertLifecycleResults(adminClient, userId, metaCampaignId, { actions });
  }

  return {
    ok: true,
    campaign_id: metaCampaignId,
    campaign_entity_id: entity?.id || null,
    headline: analysis.headline,
    summary: analysis.summary,
    composite_health: compositeHealth,
    status: facts.status,
  };
}

// Recent results for THIS product (what actually happened on past campaigns), so the
// LLM can calibrate against the account's own history, not just generic benchmarks.
// Compact + capped; null when there's no prior product or no history.
async function fetchPriorResults(adminClient, userId, productId) {
  if (!productId) return null;
  const { data } = await adminClient
    .from("product_learnings")
    .select("actual_metrics, variance, winning_angles, losing_angles")
    .eq("user_id", userId)
    .eq("product_id", productId)
    .order("created_at", { ascending: false })
    .limit(3);
  if (!data?.length) return null;
  return data.map((l) => ({
    cpa_cents: l.actual_metrics?.cpa_cents ?? null,
    roas: l.actual_metrics?.roas ?? null,
    variance: l.variance ?? null,
    winning_angles: l.winning_angles || null,
    losing_angles: l.losing_angles || null,
  }));
}

// Read the last 30 days of segment breakdowns the daily cron already synced for this
// campaign (placement / age / gender / device). No Meta call; returns [] if unsynced.
async function fetchCampaignBreakdowns(adminClient, userId, metaCampaignId) {
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const { data } = await adminClient
    .from("campaign_metrics_breakdowns")
    .select("breakdown_type, breakdown_value, spend_cents, impressions, conversions")
    .eq("user_id", userId)
    .eq("entity_id", metaCampaignId)
    .gte("date", since);
  return data || [];
}

/**
 * Deterministic window-scoped facts — the read behind the Report's window filter.
 * Re-fetches Meta at the requested window and runs the diagnosis ONLY (no LLM, no
 * DB write). Returns facts in the health API's `signals` shape so the UI can swap
 * the numbers while keeping the persisted all-time AI analysis. The canonical
 * report (notifications, approve/execute) is unaffected.
 *
 * @returns {Promise<{ ok, window, status?, signals?, error? }>}
 */
export async function scopeCampaignFacts({ adminClient, userId, accessToken, metaCampaignId, window, campaign = null }) {
  const entity = campaign || (await resolveCampaign(adminClient, userId, metaCampaignId));
  const business = await resolveBusinessContext(adminClient, userId, entity);

  const fresh = await fetchFreshCampaignData(accessToken, metaCampaignId, { window });
  if (!fresh) return { ok: false, window, error: "Could not reach Meta for this campaign." };

  // Window-independent benchmark — reuse the canonical run's persisted estimate
  // so toggling the window never fires another LLM call.
  const industryBenchmark = await readPersistedBenchmark(adminClient, userId, metaCampaignId);
  const facts = gatherFacts(fresh, { ...business.context, industry_benchmark: industryBenchmark });
  if (facts.status === "no_data") {
    return { ok: false, window, status: "no_data", error: "No performance data in this window." };
  }
  return { ok: true, window, status: facts.status, signals: factsToSignals(facts) };
}

// ── Resolution helpers ──────────────────────────────────────────────

async function resolveCampaign(adminClient, userId, metaCampaignId) {
  const { data } = await adminClient
    .from("campaigns")
    .select("id, name, product_id, meta_campaign_id")
    .eq("user_id", userId)
    .eq("meta_campaign_id", metaCampaignId)
    .maybeSingle();
  return data || null;
}

/**
 * Best-effort business context. Imported campaigns usually have no Blot plan, so
 * margin/AOV/targets are often unknown — we degrade gracefully and tell the
 * synthesis to hedge on profitability rather than guess.
 */
async function resolveBusinessContext(adminClient, userId, entity) {
  // Industry powers the sourced CTR/CVR benchmark even when there's no Blot plan.
  const { data: profile } = await adminClient
    .from("business_profiles")
    .select("industry")
    .eq("user_id", userId)
    .maybeSingle();
  const industry = profile?.industry || null;

  if (!entity?.id) {
    return {
      context: { industry },
      product: null,
      note: PROFIT_UNCONFIRMED_NOTE,
    };
  }
  const { data: plan } = await adminClient
    .from("campaign_plans")
    .select("plan_data")
    .eq("user_id", userId)
    .eq("campaign_entity_id", entity.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const pd = plan?.plan_data || {};
  const sm = pd.success_metrics || {};
  const context = {
    margin_pct: pd.margin_pct ?? sm.margin_pct ?? null,
    target_cpa_cents: sm.target_cpa_cents ?? null,
    target_roas: sm.target_roas ?? null,
    aov_cents: pd.aov_cents ?? sm.aov_cents ?? null,
    price_cents: pd.price_cents ?? null,
    industry,
  };

  // Pull the linked product (when there is one) for TWO purposes:
  //  1. economics fallback — margin/AOV/price so the profit verdict works for an
  //     imported campaign that never had a Blot plan (margin → break-even; AOV/
  //     price → per-order revenue, preferred over price by resolveRevenuePerOrder);
  //  2. CONTEXT — name/type/price/margin fed to the LLM so Blot can SEE what the
  //     campaign is selling and factor it into its read + recommendations.
  let product = null;
  if (entity.product_id) {
    const { data: p } = await adminClient
      .from("products")
      .select("title, product_type, description, price_cents, aov_cents, margin_percent")
      .eq("user_id", userId)
      .eq("id", entity.product_id)
      .maybeSingle();
    if (p) {
      product = {
        name: p.title || null,
        type: p.product_type || null,
        description: p.description ? p.description.slice(0, 300) : null,
        price_cents: p.price_cents ?? null,
        margin_pct: p.margin_percent != null ? p.margin_percent / 100 : null,
      };
      // Economics fallback — fill any field the plan didn't supply.
      if (context.margin_pct == null && p.margin_percent != null && p.margin_percent > 0) {
        context.margin_pct = p.margin_percent / 100;
      }
      context.aov_cents = context.aov_cents ?? p.aov_cents ?? null;
      context.price_cents = context.price_cents ?? p.price_cents ?? null;
    }
  }

  return { context, product, note: context.margin_pct ? null : PROFIT_UNCONFIRMED_NOTE };
}

// Steers the synthesis when we can't confirm profit (paired with the deterministic
// link-product finding). Keep it explicit: report ROAS, withhold a profit verdict,
// never recommend scaling on ROAS alone.
const PROFIT_UNCONFIRMED_NOTE =
  "No product cost or margin is linked, so I can report return on ad spend but cannot confirm real profit after cost of goods. Do not call this campaign profitable or unprofitable, and do not recommend scaling on return on ad spend alone. The link-product step is already surfaced to the owner.";

/**
 * Sourced industry benchmark for the conversion path — CTR + CVR per industry ×
 * objective via the shared 7-layer dispatcher (cited research at L5-L7; your own
 * platform/learnings data at L1-L4 once it exists). Rates are returned as
 * fractions to match the funnel bands. Best-effort: returns null on any failure
 * so the report still renders (it falls back to account-history "your average").
 */
/**
 * Product-specific CTR/CVR benchmark for the conversion path, via the funnel
 * estimator (LLM, cited, globally cached) — reasons about THIS product (industry
 * + AOV + margin + season), not a generic industry bucket. Returns rates as
 * fractions (mid of the estimator's range). Best-effort: null on decline/failure
 * so the funnel still falls back to "your average". Runs only on the canonical
 * report (Reanalyze), never on the window-scope path.
 */
async function resolveProductBenchmark({ context, campaignDetail, metaObjective, isoDate }) {
  if (!context?.industry) return null;
  const profile = profileForObjective(metaObjective);
  try {
    const est = await funnelEstimator({
      product: {
        industry: context.industry,
        aov_cents: context.aov_cents ?? null,
        margin_pct: context.margin_pct ?? null,
        price_cents: context.price_cents ?? null,
      },
      intent: {
        planned_audience_role: "all",
        planned_optimization_event: OPT_EVENT[profile.key] || null,
        planned_daily_budget_cents: campaignDetail?.dailyBudget ?? null,
        current_iso_date: isoDate,
      },
    });
    if (!est || est.declined) return null;
    const mid = (m) => (m && m.mid > 0 ? m.mid : null);
    const ctrPct = mid(est.ctr_pct);
    const cvrPct = mid(est.cvr_pct);
    if (ctrPct == null && cvrPct == null) return null;
    const src = est.ctr_pct?.sources?.[0] || est.cvr_pct?.sources?.[0] || null;
    return {
      ctr: ctrPct != null ? ctrPct / 100 : null,
      cvr: cvrPct != null ? cvrPct / 100 : null,
      confidence: est.ctr_pct?.confidence || est.cvr_pct?.confidence || "moderate",
      source: src ? (src.year ? `${src.name} (${src.year})` : src.name) : "Benchmark estimate",
    };
  } catch (err) {
    console.warn("[onDemand] product benchmark estimate failed:", err.message);
    return null;
  }
}

/**
 * The benchmark is window-independent (it's the product's expected CTR/CVR), so
 * the window-scope path reuses what the canonical run already persisted instead
 * of firing another LLM estimate. Keeps window toggles instant and LLM-free.
 */
async function readPersistedBenchmark(adminClient, userId, metaCampaignId) {
  const { data } = await adminClient
    .from("campaign_health_scores")
    .select("funnel_signal, break_even_signal")
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaignId)
    .order("computed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  const ctrMeta = data.funnel_signal?.band_meta?.ctr;
  const rrb = data.break_even_signal?.result_rate_benchmark;
  const ctr = ctrMeta?.basis === "industry" ? ctrMeta.value : null;
  const cvr = rrb?.value ?? null;
  if (ctr == null && cvr == null) return null;
  return { ctr, cvr, source: ctrMeta?.source || rrb?.source || null, confidence: ctrMeta?.confidence || rrb?.confidence || "moderate" };
}

// ── Platform findings (owner acts on Blot, not on Meta) ─────────────

/**
 * Deterministic findings the OWNER resolves on the Blot platform. Unlike lifecycle
 * actions (which execute on Meta), these carry a `platform_cta` the Report renders
 * as a navigation button. Guaranteed to surface — the model never sees or drops them.
 *
 * Today: "link your product" whenever no product is linked (any objective — it ties
 * results to what's being sold, and for a revenue campaign it's what unblocks the
 * profit verdict), or "add product cost" when a revenue campaign has a product but
 * no margin so profit can't be confirmed.
 */
function buildPlatformFindings(facts, entity) {
  const out = [];
  const econ = facts.economics || {};
  const prof = facts.objective_profile || {};
  const hasProduct = !!entity?.product_id;
  const revenue = !!prof.revenue;

  if (!hasProduct) {
    // No product linked → prompt to link one, regardless of objective. Required
    // for sales (warning — it's what unblocks the profit verdict); a recommendation
    // for everything else (info — it gives Blot context on what's being sold).
    out.push(
      revenue
        ? {
            key: "link_product",
            severity: "warning",
            title: "Link your product to confirm profit",
            detail: "No product is linked, so I can see return on ad spend but not real profit after cost of goods. Link the product you are selling and I will judge profit, not just revenue.",
            platform_cta: { type: "link_product", label: "Link product" },
          }
        : {
            key: "link_product",
            severity: "info",
            title: "Link your product for sharper analysis",
            detail: "No product is linked to this campaign. Link the product you are promoting so I can see what you are selling and factor it into my read and recommendations.",
            platform_cta: { type: "link_product", label: "Link product" },
          },
    );
  } else if (revenue && econ.profitable == null && econ.margin_known === false) {
    // Product linked but its cost/margin is missing → can't confirm profit.
    out.push({
      key: "link_product",
      severity: "warning",
      title: "Add your product cost to confirm profit",
      detail: "This campaign has a product linked but its cost is missing, so I can judge return on ad spend but not real profit after cost of goods. Add the product cost and I will track true profit.",
      platform_cta: { type: "link_product", label: "Add product cost" },
    });
  }
  return out;
}

// ── Signal builders (shared by persistence + the deterministic scope view) ──

function funnelSignal(diagnosis) {
  const funnel = diagnosis.funnel || {};
  return {
    // Keep the per-stage rate sparkline series for the conversion-path view.
    stages: (funnel.stages || []).map((s) => ({ key: s.key, label: s.label, count: s.count, rate: s.rate, rateKey: s.rateKey || null, series: s.series || [] })),
    cvr: funnel.cvr ?? null,
    bottleneck: funnel.bottleneck || null,
    bands: (diagnosis.benchmark || {}).bands || {},
    // Per-stage benchmark provenance (value/basis/source/confidence) for the UI.
    band_meta: (diagnosis.benchmark || {}).meta || {},
    source: "on_demand_report",
  };
}

function breakEvenSignal(diagnosis) {
  const econ = diagnosis.economics || {};
  const prof = diagnosis.objective_profile || {};
  return {
    // Totals for the report's trust line ("All time · 66 leads · $470 spent").
    spend_cents: econ.spend_cents ?? null,
    results: econ.results ?? null,
    cpa_cents: econ.cpa_cents ?? null,
    roas: econ.roas ?? null,
    breakeven_roas: econ.breakeven_roas ?? null,
    breakeven_cpa_cents: econ.breakeven_cpa_cents ?? null,
    revenue_per_order_cents: econ.revenue_per_order_cents ?? null,
    revenue_per_order_source: econ.revenue_per_order_source ?? null,
    profitable: econ.profitable ?? null,
    margin_known: econ.margin_known ?? false,
    // Objective context so the UI labels the right metric (cost per lead vs
    // cost per purchase) and only shows ROAS for revenue objectives.
    revenue: prof.revenue ?? true,
    result_label: prof.result_label || "Result",
    result_rate_label: prof.result_rate_label ?? null,
    cost_label: prof.cost_label || "Cost per result",
    objective_label: prof.label || null,
    // The one-metric trend line (ROAS or cost per result over time).
    result_trend: diagnosis.result_trend || null,
    // Sourced benchmark for the result rate (Lead rate / Buy rate = CVR).
    result_rate_benchmark: diagnosis.result_rate_benchmark || null,
  };
}

function segmentSignal(diagnosis) {
  const adSets = diagnosis.ad_sets || [];
  const totalSpend = adSets.reduce((s, a) => s + (a.spend || 0), 0);
  return {
    ad_sets: adSets.map((a) => ({
      name: a.name,
      roas: a.roas,
      costPerResult: a.costPerResult,
      cpa_cents: a.cpa_cents ?? null,
      profitable: a.profitable ?? null,
      sufficient: a.significance?.sufficient ?? null,
      // Spend share drives the breakdown bar (how much budget each ad set holds).
      spend_pct: totalSpend > 0 ? Math.round(((a.spend || 0) / totalSpend) * 100) : null,
      status: a.effectiveStatus || null,
    })),
  };
}

function creativeSignal(diagnosis) {
  const ads = diagnosis.ads || [];
  const totalSpend = ads.reduce((s, a) => s + (a.spend || 0), 0);
  return {
    ads: ads.slice(0, 8).map((a) => ({
      name: a.name,
      ctr: a.ctr,
      conversions: a.conversions,
      cpa_cents: a.cpa_cents ?? null,
      profitable: a.profitable ?? null,
      sufficient: a.significance?.sufficient ?? null,
      // Spend share drives the breakdown bar (how much budget each ad holds).
      spend_pct: totalSpend > 0 ? Math.round(((a.spend || 0) / totalSpend) * 100) : null,
      status: a.effectiveStatus || null,
    })),
  };
}

/**
 * Deterministic FACTS in the same shape the health API returns under `signals`.
 * Used by the window-scope view (no LLM, no persistence) so a window toggle can
 * re-scope the numbers without regenerating the AI analysis.
 */
export function factsToSignals(facts) {
  return {
    break_even: breakEvenSignal(facts),
    funnel: funnelSignal(facts),
    segment: segmentSignal(facts),
    creative: creativeSignal(facts),
    trajectory: facts.trend || null,
    benchmark: facts.benchmark || null,
  };
}

// ── Persistence mappers ─────────────────────────────────────────────

function toHealthScore(facts, analysis, compositeHealth) {
  return {
    compositeHealth: compositeHealth || analysis.composite_health || "unknown",
    funnel: funnelSignal(facts),
    // The verdict shown under the status. headline (one line) + summary (the read)
    // ride break_even so they use the existing JSONB column (no schema change).
    // ReportRead shows summary; the chat ReportLinkCard reads it too.
    breakEven: {
      ...breakEvenSignal(facts),
      headline: analysis.headline || null,
      summary: analysis.summary || null,
    },
    trajectory: facts.trend || null,
    benchmark: facts.benchmark || null,
    segment: segmentSignal(facts),
    creative: creativeSignal(facts),
  };
}

function toDiagnoses(operational = [], platform = []) {
  // Operational findings (deterministic, guaranteed) — validity issues that must
  // never be dropped. The read narrates them; they are NOT recommendations.
  const opRows = operational.map((o) => ({
    ruleKey: `ondemand_op_${o.key}`,
    severity: mapFindingSeverity(o.severity),
    title: o.title,
    description: o.detail,
    prescription: null,
    signalData: { source: "on_demand_report", operational: true, key: o.key },
  }));
  // Platform findings — owner acts on Blot. The platform_cta rides signal_data so
  // the Report can render a navigation button (no Meta execution path).
  const platformRows = platform.map((p) => ({
    ruleKey: `ondemand_platform_${p.key}`,
    severity: mapFindingSeverity(p.severity),
    title: p.title,
    description: p.detail,
    prescription: null,
    signalData: { source: "on_demand_report", platform: true, key: p.key, platform_cta: p.platform_cta },
  }));
  return [...opRows, ...platformRows];
}

// diagnosis_results CHECK admits info|watch|warning|critical.
function mapFindingSeverity(s) {
  return ["info", "watch", "warning", "critical"].includes(s) ? s : "info";
}

// campaign_health_scores is append-only (no unique key — upsertRows.upsertHealthScore's
// onConflict is a no-op error against this schema). Insert a fresh evaluation row;
// fetchCampaignHealthData reads newest-first.
async function insertHealthScore(adminClient, userId, campaignId, score) {
  const now = new Date();
  const { error } = await adminClient.from("campaign_health_scores").insert({
    user_id: userId,
    campaign_id: campaignId,
    // `date` is NOT NULL (append-only: one row per user/campaign/day, v5 migration).
    date: now.toISOString().slice(0, 10),
    computed_at: now.toISOString(),
    composite_health: score.compositeHealth,
    funnel_signal: score.funnel,
    break_even_signal: score.breakEven,
    trajectory_signal: score.trajectory,
    benchmark_signal: score.benchmark,
    segment_signal: score.segment,
    creative_signal: score.creative,
  });
  // Throw (not swallow): a failed health write means an empty Report tab. Surface
  // it so the tool reports failure instead of a hollow "report ready".
  if (error) throw new Error(`health write failed: ${error.message}`);
}

async function expireStaleOnDemand(adminClient, userId, metaCampaignId) {
  const nowIso = new Date().toISOString();
  await adminClient
    .from("diagnosis_results")
    .update({ status: "expired", resolved_at: nowIso })
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaignId)
    .eq("status", "pending")
    .like("rule_key", "ondemand_%");
  await adminClient
    .from("lifecycle_actions")
    .update({ status: "expired" })
    .eq("user_id", userId)
    .eq("campaign_id", metaCampaignId)
    .eq("status", "pending")
    .eq("signal_data->>source", "on_demand_report");
}

// ── Fallbacks ───────────────────────────────────────────────────────

// Used ONLY when the LLM call fails. Be honest that the written read is missing —
// the numbers below are still accurate (deterministic) — instead of faking a
// confident "nothing to do" verdict. Recommendations stay empty (we don't guess).
function fallbackAnalysis(facts) {
  const econ = facts.economics || {};
  let composite = "unknown";
  if (facts.status !== "data_insufficient") {
    if (econ.profitable === true) composite = "healthy";
    else if (econ.profitable === false) composite = "warning";
  }
  return {
    composite_health: composite,
    headline: "Couldn't finish reading this campaign just now.",
    summary:
      "The numbers below are accurate and up to date, but I hit a snag writing the full analysis. Tap Reanalyze to try again.",
    recommendations: [],
  };
}

function fail(entity, metaCampaignId, message) {
  return {
    ok: false,
    campaign_id: metaCampaignId,
    campaign_entity_id: entity?.id || null,
    error: message,
    status: "error",
  };
}
