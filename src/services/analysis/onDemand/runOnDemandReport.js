/**
 * On-demand campaign report — orchestrator.
 *
 * The chat tool and the Report tab's "Reanalyze" button both call this. It runs
 * the lean live-Meta analyzer end to end and writes the result into the EXISTING
 * persistence tables (campaign_health_scores, diagnosis_results, lifecycle_actions)
 * so the Report tab (useCampaignHealth), the approve/deny + execute-on-Meta path
 * (PATCH /api/lifecycle-actions), and cross-session chat continuity
 * (assembleCampaignContext) all work for free. No schema change.
 *
 * Pipeline:  fetch (live Meta) → diagnose (deterministic) → synthesize (1 LLM)
 *            → guardrails (resolve refs, drop sub-significance) → persist.
 */

import { fetchFreshCampaignData } from "@/services/analysis/fetchFreshData";
import { buildDiagnosis, MIN_IMPRESSIONS } from "./buildDiagnosis";
import { synthesizeReport } from "./synthesizeReport";
import { upsertDiagnoses } from "@/services/analysis/upsertRows";
import { upsertLifecycleResults, mapActionSeverity } from "@/services/analysis/lifecycleUpsert";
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

const ENTITY_REQUIRED_ACTIONS = new Set(["kill_ad", "kill_adset"]);
const HARD_ACTIONS = new Set(["scale_budget", "reduce_budget", "kill_ad", "kill_adset"]);

/**
 * @param {object} args
 * @param {object} args.adminClient   - Supabase admin client (RLS bypass, matches cron writers)
 * @param {string} args.userId
 * @param {string} args.accessToken   - Meta access token
 * @param {string} args.metaCampaignId
 * @param {object} [args.campaign]     - campaigns row { id, name, product_id } if already resolved
 * @returns {Promise<{ ok, campaign_id, campaign_entity_id, headline, summary, composite_health, status, error? }>}
 */
export async function runOnDemandReport({ adminClient, userId, accessToken, metaCampaignId, campaign = null }) {
  // 1. Resolve the campaign entity (UUID for the report link) + business context.
  const entity = campaign || (await resolveCampaign(adminClient, userId, metaCampaignId));
  const business = await resolveBusinessContext(adminClient, userId, entity);

  // 2. Live Meta fetch.
  const fresh = await fetchFreshCampaignData(accessToken, metaCampaignId);
  if (!fresh) {
    return fail(entity, metaCampaignId, "Could not reach Meta for this campaign.");
  }

  // 3. Product-specific CTR/CVR benchmark (funnel estimator) for the funnel.
  const objective = fresh.campaignDetail?.objective || null;
  const industryBenchmark = await resolveProductBenchmark({
    context: business.context,
    campaignDetail: fresh.campaignDetail,
    metaObjective: objective,
    isoDate: new Date().toISOString().slice(0, 10),
  });

  // 4. Deterministic diagnosis.
  const diagnosis = buildDiagnosis(fresh, { ...business.context, industry_benchmark: industryBenchmark });
  if (diagnosis.status === "no_data") {
    return fail(entity, metaCampaignId, "No performance data yet for this campaign.");
  }

  // 5. LLM synthesis.
  const synth = await synthesizeReport(diagnosis, {
    campaignName: entity?.name || "this campaign",
    objective,
    businessContextNote: business.note,
  });
  const synthesis = synth.ok ? synth.synthesis : fallbackSynthesis(diagnosis);

  // A critical operational issue (rejected, delivery stopped) is a hard fact —
  // the verdict is critical no matter what the model returned.
  const operational = diagnosis.operational || [];
  const compositeHealth = operational.some((o) => o.severity === "critical")
    ? "critical"
    : synthesis.composite_health || "unknown";

  // 6. Guardrails — resolve target refs to real Meta ids, drop unsafe recs.
  const actions = resolveRecommendations(synthesis.recommendations, diagnosis, metaCampaignId);

  // 7. Persist (pre-expire stale on-demand rows; append a fresh health row).
  //    Operational findings are merged in deterministically so a budget-stopped
  //    or pixel-not-firing alert can never be dropped by the model.
  await expireStaleOnDemand(adminClient, userId, metaCampaignId);
  await insertHealthScore(adminClient, userId, metaCampaignId, toHealthScore(diagnosis, synthesis, compositeHealth));
  await upsertDiagnoses(adminClient, userId, metaCampaignId, toDiagnoses(synthesis, operational));
  if (actions.length) {
    await upsertLifecycleResults(adminClient, userId, metaCampaignId, { actions });
  }

  return {
    ok: true,
    campaign_id: metaCampaignId,
    campaign_entity_id: entity?.id || null,
    headline: synthesis.headline,
    summary: synthesis.summary,
    composite_health: compositeHealth,
    status: diagnosis.status,
  };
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
  const diagnosis = buildDiagnosis(fresh, { ...business.context, industry_benchmark: industryBenchmark });
  if (diagnosis.status === "no_data") {
    return { ok: false, window, status: "no_data", error: "No performance data in this window." };
  }
  return { ok: true, window, status: diagnosis.status, signals: diagnosisToSignals(diagnosis) };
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
      note: "Margin and target are unknown, so profitability is judged on return on ad spend only.",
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
  const marginPct = pd.margin_pct ?? sm.margin_pct ?? null;
  const context = {
    margin_pct: marginPct,
    target_cpa_cents: sm.target_cpa_cents ?? null,
    target_roas: sm.target_roas ?? null,
    aov_cents: pd.aov_cents ?? sm.aov_cents ?? null,
    price_cents: pd.price_cents ?? null,
    industry,
  };
  const note = marginPct
    ? null
    : "Margin and target are unknown, so profitability is judged on return on ad spend only.";
  return { context, note };
}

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

// ── Guardrails ──────────────────────────────────────────────────────

function resolveRecommendations(recs = [], diagnosis, metaCampaignId) {
  const adsets = diagnosis.ad_sets || [];
  const ads = diagnosis.ads || [];
  // Hard live actions (scale/kill/budget) make no sense on thin data OR on a
  // campaign that has already ended — an ended campaign is a retrospective.
  const noHardActions = diagnosis.status !== "ok" || diagnosis.campaign_state === "ended";
  const seen = new Set();
  const out = [];

  for (const r of recs) {
    if (noHardActions && HARD_ACTIONS.has(r.action_type)) continue;

    let entityType = "campaign";
    let entityId = metaCampaignId;
    let targetEntity = null;

    if (r.target_ref) {
      const [kind, idxStr] = String(r.target_ref).split(":");
      const idx = Number.parseInt(idxStr, 10);
      const pool = kind === "adset" ? adsets : kind === "ad" ? ads : null;
      targetEntity = pool && Number.isInteger(idx) ? pool[idx] : null;
      if ((kind === "adset" || kind === "ad")) {
        if (!targetEntity?.id) continue; // unresolvable / hallucinated target → drop
        entityType = kind === "adset" ? "adset" : "ad";
        entityId = targetEntity.id;
      }
    }

    // Action/entity coherence.
    if (r.action_type === "kill_ad" && entityType !== "ad") continue;
    if (r.action_type === "kill_adset" && entityType !== "adset") continue;
    if (ENTITY_REQUIRED_ACTIONS.has(r.action_type) && !targetEntity) continue;

    // Per-entity significance: don't kill an ad that hasn't been seen enough.
    if (r.action_type === "kill_ad" && (targetEntity?.impressions || 0) < MIN_IMPRESSIONS) continue;

    const dedupeKey = `${entityType}:${entityId}:${r.action_type}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    out.push({
      entityType,
      entityId,
      actionType: r.action_type,
      severity: mapActionSeverity(r.severity),
      reasoning: r.reasoning,
      proposedValue: r.proposed_value || {},
      signalData: { source: "on_demand_report", target_ref: r.target_ref || null },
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
    cpa_cents: econ.cpa_cents ?? null,
    roas: econ.roas ?? null,
    breakeven_roas: econ.breakeven_roas ?? null,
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
export function diagnosisToSignals(diagnosis) {
  return {
    break_even: breakEvenSignal(diagnosis),
    funnel: funnelSignal(diagnosis),
    segment: segmentSignal(diagnosis),
    creative: creativeSignal(diagnosis),
    trajectory: diagnosis.trend || null,
    benchmark: diagnosis.benchmark || null,
  };
}

// ── Persistence mappers ─────────────────────────────────────────────

function toHealthScore(diagnosis, synthesis, compositeHealth) {
  return {
    compositeHealth: compositeHealth || synthesis.composite_health || "unknown",
    funnel: funnelSignal(diagnosis),
    // The one-line verdict sentence shown under the status. Lives on break_even
    // so it rides the existing JSONB column (no schema change).
    breakEven: { ...breakEvenSignal(diagnosis), headline: synthesis.headline || null },
    trajectory: diagnosis.trend || null,
    benchmark: diagnosis.benchmark || null,
    segment: segmentSignal(diagnosis),
    creative: creativeSignal(diagnosis),
  };
}

function toDiagnoses(synthesis, operational = []) {
  // Operational findings first (deterministic, guaranteed). The synthesis is
  // told not to repeat these in its own findings, so there is no duplication.
  const opRows = operational.map((o) => ({
    ruleKey: `ondemand_op_${o.key}`,
    severity: mapFindingSeverity(o.severity),
    title: o.title,
    description: o.detail,
    prescription: null,
    signalData: { source: "on_demand_report", operational: true, key: o.key },
  }));
  const findingRows = (synthesis.findings || []).map((f, i) => ({
    ruleKey: `ondemand_${f.stage || "general"}_${i}`,
    severity: mapFindingSeverity(f.severity),
    title: f.title,
    description: f.description,
    prescription: null,
    signalData: { source: "on_demand_report", stage: f.stage || null },
  }));
  return [...opRows, ...findingRows];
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

function fallbackSynthesis(diagnosis) {
  const econ = diagnosis.economics || {};
  let composite = "unknown";
  if (diagnosis.status === "data_insufficient") composite = "unknown";
  else if (econ.profitable === true) composite = "healthy";
  else if (econ.profitable === false) composite = "warning";
  return {
    composite_health: composite,
    headline: diagnosis.status === "data_insufficient"
      ? "Still collecting data on this campaign."
      : "Here is where this campaign stands.",
    summary: diagnosis.status === "data_insufficient"
      ? "This campaign has not gathered enough data yet for a confident read. Check back once it has more impressions and clicks."
      : "Review the funnel and metrics below for where this campaign is winning and where it is leaking.",
    findings: [],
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
