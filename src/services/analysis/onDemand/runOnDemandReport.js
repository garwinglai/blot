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

  // 3. Deterministic diagnosis.
  const diagnosis = buildDiagnosis(fresh, business.context);
  if (diagnosis.status === "no_data") {
    return fail(entity, metaCampaignId, "No performance data yet for this campaign.");
  }

  // 4. LLM synthesis.
  const objective = fresh.campaignDetail?.objective || null;
  const synth = await synthesizeReport(diagnosis, {
    campaignName: entity?.name || "this campaign",
    objective,
    businessContextNote: business.note,
  });
  const synthesis = synth.ok ? synth.synthesis : fallbackSynthesis(diagnosis);

  // 5. Guardrails — resolve target refs to real Meta ids, drop unsafe recs.
  const actions = resolveRecommendations(synthesis.recommendations, diagnosis, metaCampaignId);

  // 6. Persist (pre-expire stale on-demand rows; append a fresh health row).
  await expireStaleOnDemand(adminClient, userId, metaCampaignId);
  await insertHealthScore(adminClient, userId, metaCampaignId, toHealthScore(diagnosis, synthesis));
  await upsertDiagnoses(adminClient, userId, metaCampaignId, toDiagnoses(synthesis));
  if (actions.length) {
    await upsertLifecycleResults(adminClient, userId, metaCampaignId, { actions });
  }

  return {
    ok: true,
    campaign_id: metaCampaignId,
    campaign_entity_id: entity?.id || null,
    headline: synthesis.headline,
    summary: synthesis.summary,
    composite_health: synthesis.composite_health,
    status: diagnosis.status,
  };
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
  if (!entity?.id) return { context: {}, note: "Margin and target are unknown, so profitability is judged on return on ad spend only." };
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
  };
  const note = marginPct
    ? null
    : "Margin and target are unknown, so profitability is judged on return on ad spend only.";
  return { context, note };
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

// ── Persistence mappers ─────────────────────────────────────────────

function toHealthScore(diagnosis, synthesis) {
  const econ = diagnosis.economics || {};
  const funnel = diagnosis.funnel || {};
  return {
    compositeHealth: synthesis.composite_health || "unknown",
    funnel: {
      stages: (funnel.stages || []).map((s) => ({ key: s.key, label: s.label, count: s.count, rate: s.rate })),
      cvr: funnel.cvr ?? null,
      bottleneck: funnel.bottleneck || null,
      source: "on_demand_report",
    },
    breakEven: {
      cpa_cents: econ.cpa_cents ?? null,
      roas: econ.roas ?? null,
      breakeven_roas: econ.breakeven_roas ?? null,
      profitable: econ.profitable ?? null,
      margin_known: econ.margin_known ?? false,
    },
    trajectory: diagnosis.trend || null,
    benchmark: diagnosis.benchmark || null,
    segment: { ad_sets: (diagnosis.ad_sets || []).map((a) => ({ name: a.name, roas: a.roas, costPerResult: a.costPerResult })) },
    creative: { ads: (diagnosis.ads || []).slice(0, 6).map((a) => ({ name: a.name, ctr: a.ctr, conversions: a.conversions })) },
  };
}

function toDiagnoses(synthesis) {
  return (synthesis.findings || []).map((f, i) => ({
    ruleKey: `ondemand_${f.stage || "general"}_${i}`,
    severity: mapFindingSeverity(f.severity),
    title: f.title,
    description: f.description,
    prescription: null,
    signalData: { source: "on_demand_report", stage: f.stage || null },
  }));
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
