/**
 * Build campaign context for chat system prompt injection.
 * Read-only: queries stored cron results, formats as markdown.
 * Never crashes chat — returns empty string on any error.
 *
 * Two entry points:
 * - buildCampaignContext()      — health-only (used by campaign-specific conversations)
 * - assembleCampaignContext()   — full context: plan, health, decisions, checkpoints, learnings
 *                                  (used when campaigns panel is open)
 */

import { fetchCampaignHealthData } from "./fetchCampaignHealthData";
import { syncAdVersions } from "@/services/metaAds/syncAdVersions";
import { formatWordingResults } from "@/lib/ads/creative/wordingResults";
import { fetchFreshCampaignData } from "./fetchFreshData";
import { buildPlanSummary } from "./onDemand/planSummary";
import { getAdAccountSpendingStatus } from "@/services/meta/campaigns/read";
import { buildBreakdownSections } from "@/services/meta/campaignContext";
import { buildAccountSpendBlock } from "./campaignContextFormatters";
import { dogfoodLog } from "@/lib/utils/dogfoodLog";
import { buildLifecycleTimeline } from "./buildLifecycleTimeline";
import { detectLifecycleStage, getStageRules } from "@/playbooks/campaignLifecyclePlaybook";
import { isEcomAnalyzerObjective, objectiveAgnosticLabel } from "./objectiveGuard";
import { formatDate } from "@/lib/utils/dateFormat";
import { buildCreativeHistoryContext } from "./creativeHistoryContext";
import { fetchCreativeLedger, formatCreativeLedger } from "./creativeLedger";
import { chatViewOf } from "@/lib/ai/agents/blot/simple/campaignAnalystSlim";
import { slimFactsForPrompt } from "./onDemand/factView/slimFacts";

// ── Health-only context (existing) ──────────────────────────────

export async function buildCampaignContext(supabase, userId, campaignId) {
  try {
    const dataMap = await fetchCampaignHealthData(supabase, userId, [campaignId]);
    const { health, diagnoses, actions, evaluations, ledger, ledgerCompleted } = dataMap[campaignId] || {};
    // The live board splits open items from resolved history; chat wants BOTH — open items to
    // work, resolved ones so Blot never re-asks an answered question. fmtLedger filters by status.
    const allLedger = [...(ledger || []), ...(ledgerCompleted || [])];

    if (!health && !diagnoses?.length && !actions?.length) {
      return "\n[CAMPAIGN HEALTH] Data still collecting — scores appear after 48 hours of running.\n";
    }

    let context = "\n[CAMPAIGN HEALTH]\n";
    if (health) context += fmtHealthBlock(health);
    if (diagnoses?.length) context += fmtDiagnoses(diagnoses);
    if (evaluations?.length) context += fmtEvaluations(evaluations);
    if (actions?.length) context += fmtActions(actions);
    if (allLedger.length) context += fmtLedger(allLedger);
    const be = health?.break_even_signal || {};
    dogfoodLog(
      `[BLOT DOGFOOD] pinned health context: verdict=${health?.composite_health || "none"} read_body=${be.body ? `${be.body.length} chars` : "MISSING"} fact_sheet=${be.fact_sheet ? `${JSON.stringify(be.fact_sheet).length} chars (continuity grounding injected)` : "MISSING (pre-change row — reanalyze to populate)"} advisories=${(be.advisories || []).length}`,
    );
    return context;
  } catch (err) {
    console.error("[buildCampaignContext] Failed:", err.message);
    return "";
  }
}

// ── Strategy + change-ledger context (completes the pinned chat) ─────────────

/**
 * DB-only strategy + change-ledger context that COMPLETES the pinned analyst
 * context so a post-launch chat reasons over ALL context, not just live metrics
 * + health. Adds the plan it launched on, the decision log (ongoing changes),
 * plan checkpoints, and product learnings — the strategic intent + change
 * history buildCampaignContext (health + advisory ledger) and fetchCampaignContext
 * (live Meta structure) don't carry. No Meta calls; all from the DB.
 *
 * The plan renders here ONLY when the stored analysis hasn't already persisted
 * one (buildCampaignContext's health block renders be.plan when it has), mirroring
 * assembleCampaignContext's dedup so the plan never doubles.
 *
 * `campaignId` may be a campaigns-table UUID or a Meta campaign id.
 */
export async function buildStrategyLedgerContext(supabase, userId, campaignId) {
  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId);
    const { data: campaign } = isUuid
      ? await supabase.from("campaigns").select("id, meta_campaign_id, product_id").eq("user_id", userId).eq("id", campaignId).maybeSingle()
      : await supabase.from("campaigns").select("id, meta_campaign_id, product_id").eq("user_id", userId).eq("meta_campaign_id", campaignId).maybeSingle();
    if (!campaign) return "";
    const metaId = campaign.meta_campaign_id;

    const [planResult, decisionResult, learningsResult, checkpointResult, healthMap, productResult] = await Promise.all([
      supabase.from("campaign_plans")
        .select("plan_data").eq("campaign_entity_id", campaign.id)
        .order("created_at", { ascending: false }).limit(1).maybeSingle(),
      metaId
        ? supabase.from("decision_log")
            .select("action_type, entity_type, entity_id, params, error, outcome, post_metrics, executed_at, recommendation, action_taken, created_at")
            .eq("user_id", userId).eq("campaign_id", metaId)
            .order("created_at", { ascending: false }).limit(5)
        : Promise.resolve({ data: [] }),
      campaign.product_id
        ? supabase.from("product_learnings")
            .select("winning_angles, losing_angles, actual_metrics, projected_metrics, variance, blot_assessment, total_spend_cents")
            .eq("user_id", userId).eq("product_id", campaign.product_id)
            .order("created_at", { ascending: false }).limit(1).maybeSingle()
        : Promise.resolve({ data: null }),
      metaId
        ? supabase.from("plan_checkpoints")
            .select("checkpoint_day, checkpoint_type, projected_metrics, actual_metrics, variance, assessment, recommendation")
            .eq("user_id", userId).eq("campaign_id", metaId)
            .order("checkpoint_day", { ascending: false }).limit(3)
        : Promise.resolve({ data: [] }),
      metaId ? fetchCampaignHealthData(supabase, userId, [metaId]) : Promise.resolve({}),
      // The product this campaign sells. Its ID has to be IN the prompt: a mid-flight
      // creative refresh needs to name the product to generate an ad of it, and
      // read_business with action products reports has_image without ever returning a URL. With no
      // id to pass, the model scavenges whatever image URL is in reach — which is how a
      // brand logo ended up rendered as the product.
      campaign.product_id
        ? supabase.from("products").select("id, title, description, product_url").eq("user_id", userId).eq("id", campaign.product_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const pd = planResult?.data?.plan_data || {};
    const decisions = decisionResult?.data || [];
    const learnings = learningsResult?.data || null;
    const checkpoints = checkpointResult?.data || [];
    const health = metaId ? (healthMap?.[metaId]?.health || null) : null;

    let ctx = "";
    const product = productResult?.data || null;
    if (product) ctx += fmtCampaignProduct(product);
    // Plan: only when the analysis hasn't already persisted one (that renders in
    // the health block) — mirrors assembleCampaignContext so the plan never doubles.
    if (!health?.break_even_signal?.plan) {
      const planSummary = buildPlanSummary(pd);
      if (planSummary) ctx += fmtPlanContext(planSummary);
    }
    if (decisions.length) ctx += fmtDecisions(decisions);
    if (checkpoints.length) ctx += fmtCheckpoints(checkpoints);
    if (learnings) ctx += fmtLearnings(learnings);
    return ctx;
  } catch (err) {
    console.error("[buildStrategyLedgerContext] Failed:", err.message);
    return "";
  }
}

// ── Full campaign context (Phase 3A) ────────────────────────────

/**
 * Assemble comprehensive campaign context for chat injection.
 * Takes a campaign entity UUID (campaigns table), fetches campaign row,
 * linked plan, health, diagnoses, decisions, checkpoints, and learnings.
 *
 * @param {object} supabase - User-scoped Supabase client
 * @param {string} userId
 * @param {string} campaignId - UUID from campaigns table or Meta campaign ID
 * @param {string|null} accessToken - Meta API token (optional; enables fresh metrics)
 * @param {string|null} adAccountId - Meta ad account id (optional; enables account spend-cap read)
 * @param {object} [options] - { includeBreakdowns } — fetch placement/geo/device splits (analyze turns)
 * @returns {Promise<string>} Formatted context block or empty string
 */
export async function assembleCampaignContext(supabase, userId, campaignId, accessToken = null, adAccountId = null, options = {}) {
  const timeZone = options.timeZone || null;
  try {
    // campaignId may be a UUID (DB campaigns table) or a numeric Meta campaign ID
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId);
    const { data: campaign } = isUuid
      ? await supabase.from("campaigns").select("id, name, status, source, meta_campaign_id, product_id").eq("id", campaignId).maybeSingle()
      : await supabase.from("campaigns").select("id, name, status, source, meta_campaign_id, product_id").eq("meta_campaign_id", campaignId).maybeSingle();

    // No DB row = a Meta-account campaign Blot never imported (or a stale id). NEVER return "" — the
    // owner has this campaign open, so chat must know it's in view and read its empty state instead of
    // acting like no campaign is selected. Give the live Meta metrics when the id is a reachable Meta
    // campaign; otherwise say plainly there's nothing yet. Either way Blot grounds on truth, not a void.
    if (!campaign) {
      const metaOnlyId = isUuid ? null : campaignId;
      if (metaOnlyId && accessToken) {
        const freshData = await fetchFreshCampaignData(accessToken, metaOnlyId).catch(() => null);
        if (freshData) {
          let ctx = `\n\n[CAMPAIGN CONTEXT]\nMeta ID: ${metaOnlyId}`;
          ctx += `\nNote: This campaign isn't tracked in Blot yet — no saved analysis, plan, or health. Reason ONLY from the live Meta metrics below. If the owner asks for analysis, tell them there's no Blot analysis for this campaign yet and offer to run one. Never invent numbers you don't see here.`;
          ctx += fmtFreshMetrics(freshData, timeZone);
          return ctx;
        }
      }
      return `\n\n[CAMPAIGN CONTEXT]\nThe owner has a campaign open, but Blot has no saved data or live metrics for it yet. If they ask about it, say plainly there's no analysis for this campaign yet (it may be new, still collecting data, or not managed by Blot) and offer to run one — do not invent numbers or a verdict.`;
    }

    const metaId = campaign.meta_campaign_id;

    // Parallel fetch all related data (DB + optional fresh Meta metrics)
    const [planResult, healthData, decisionResult, learningsResult, checkpointResult, freshData, dailyMetricsResult, accountStatus, breakdownSections, productResult] = await Promise.all([
      supabase.from("campaign_plans")
        .select("id, status, plan_data")
        .eq("campaign_entity_id", campaign.id)
        .order("created_at", { ascending: false })
        .limit(1).maybeSingle(),
      metaId ? fetchCampaignHealthData(supabase, userId, [metaId]) : Promise.resolve({}),
      metaId
        ? supabase.from("decision_log")
            .select("action_type, entity_type, entity_id, params, error, outcome, post_metrics, executed_at, recommendation, action_taken, created_at")
            .eq("user_id", userId).eq("campaign_id", metaId)
            .order("created_at", { ascending: false }).limit(5)
        : Promise.resolve({ data: [] }),
      campaign.product_id
        ? supabase.from("product_learnings")
            .select("winning_angles, losing_angles, actual_metrics, projected_metrics, variance, blot_assessment, total_spend_cents")
            .eq("user_id", userId).eq("product_id", campaign.product_id)
            .order("created_at", { ascending: false }).limit(1).maybeSingle()
        : Promise.resolve({ data: null }),
      metaId
        ? supabase.from("plan_checkpoints")
            .select("checkpoint_day, checkpoint_type, projected_metrics, actual_metrics, variance, assessment, recommendation")
            .eq("user_id", userId).eq("campaign_id", metaId)
            .order("checkpoint_day", { ascending: false }).limit(3)
        : Promise.resolve({ data: [] }),
      (metaId && accessToken)
        ? fetchFreshCampaignData(accessToken, metaId).catch(() => null)
        : Promise.resolve(null),
      // Daily metrics for lifecycle timeline reconstruction (start/stop pattern detection)
      metaId
        ? supabase.from("campaign_metrics_daily")
            .select("date, spend_cents, impressions, clicks, conversions, conversion_value_cents")
            .eq("user_id", userId).eq("campaign_id", metaId).eq("entity_type", "campaign")
            .order("date", { ascending: true })
        : Promise.resolve({ data: [] }),
      // Account-wide spending limit (the cap that throttles EVERY campaign when
      // hit). Account-level, not in the per-campaign data — inject it so chat can
      // answer "what's my spend cap?" directly instead of guessing it can't see it.
      (accessToken && adAccountId)
        ? getAdAccountSpendingStatus(accessToken, adAccountId).catch(() => null)
        : Promise.resolve(null),
      // Placement / geo / device breakdowns — only on analyze turns (extra Meta calls). Without
      // this, a VIEWED campaign (vs a pinned one) had no breakdowns and Blot couldn't answer
      // "which placement is wasting budget?".
      (options.includeBreakdowns && metaId && accessToken)
        ? buildBreakdownSections(accessToken, metaId, { datePreset: "maximum" }).catch(() => "")
        : Promise.resolve(""),
      // The product this campaign sells. campaign.product_id was already being read here to look
      // up product_learnings, but the product ROW itself was never fetched, so a campaign the
      // owner linked a product to by hand still reached chat with no product, no product_id and
      // no destination URL — and Blot answered "there's no product linked to this campaign",
      // pointing at the panel where the owner could plainly see one.
      campaign.product_id
        ? supabase.from("products").select("id, title, description, product_url")
            .eq("user_id", userId).eq("id", campaign.product_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);

    const plan = planResult?.data;
    const pd = plan?.plan_data || {};
    const { health, diagnoses, actions, evaluations, ledger, ledgerCompleted } = metaId ? (healthData[metaId] || {}) : {};
    const allLedger = [...(ledger || []), ...(ledgerCompleted || [])];
    const decisions = decisionResult?.data || [];
    const learnings = learningsResult?.data || null;
    const checkpoints = checkpointResult?.data || [];
    const dailyMetrics = dailyMetricsResult?.data || [];

    // Build lifecycle timeline from stored daily metrics (detects start/stop patterns)
    const startDate = freshData?.campaignDetail?.startTime || null;
    const lifecycle = buildLifecycleTimeline(dailyMetrics, startDate, timeZone);

    // Build formatted context block
    let ctx = `\n\n[CAMPAIGN CONTEXT: ${campaign.name}]`;
    ctx += `\nStatus: ${campaign.status} | Source: ${campaign.source}`;
    if (metaId) ctx += ` | Meta ID: ${metaId}`;
    // Up front, with the campaign's identity: what it sells and where that lives. A campaign
    // imported from Meta has no Blot plan to carry a destination, so this is the ONLY place a
    // landing page comes from for one — and it is exactly the campaign most likely to be asked
    // about, since the owner linked the product by hand to get an analysis in the first place.
    if (productResult?.data) ctx += fmtCampaignProduct(productResult.data);

    if (freshData) ctx += fmtFreshMetrics(freshData, timeZone);
    if (accountStatus) ctx += "\n\n" + buildAccountSpendBlock(accountStatus, "ACCOUNT SPENDING LIMIT (account-wide — caps EVERY campaign, not just this one):");
    if (breakdownSections) ctx += "\n\n" + breakdownSections;
    if (lifecycle) ctx += `\n\n[CAMPAIGN LIFECYCLE]\n${lifecycle.summary}`;
    // Plan: prefer the plan the analysis persisted — it renders inside fmtHealthBlock below,
    // identical to what the report used. Only when there's no analysis yet do we render the live
    // plan_data here, so the campaigns-panel view still shows the strategy it launched on.
    if (!health?.break_even_signal?.plan) {
      const planSummary = buildPlanSummary(pd);
      if (planSummary) ctx += fmtPlanContext(planSummary);
    }
    if (health) ctx += (chatViewOf() === "slim" ? "\n\n" : `\n\nHEALTH: ${health.composite_health?.toUpperCase() || "UNKNOWN"}\n`) + fmtHealthBlock(health);
    if (diagnoses?.length) ctx += fmtDiagnoses(diagnoses);
    if (evaluations?.length) ctx += fmtEvaluations(evaluations);
    if (actions?.length) ctx += fmtActions(actions);
    if (allLedger.length) ctx += fmtLedger(allLedger);
    if (decisions.length) ctx += fmtDecisions(decisions, timeZone);
    if (checkpoints.length) ctx += fmtCheckpoints(checkpoints);
    if (learnings) ctx += fmtLearnings(learnings);
    // Which idea each live ad was testing, and what that idea cost. Same block the
    // pinned analyst chat gets (routeHandler) — a campaign opened from the panel or the
    // picker must not have a shallower creative memory than one opened from the report.
    // The FULL test history, including creatives that are paused, deleted, or were
    // never pushed. The block below it covers only what Meta still returns, which
    // silently forgets an idea the moment its ad is killed — and a killed ad is
    // exactly the one whose angle must not be re-pitched.
    // Record any ad changed in Ads Manager since Blot last looked, BEFORE reading the history,
    // so the history credits each ad's results to the words it is actually showing.
    if (freshData?.adCreatives?.length) await syncAdVersions(supabase, userId, freshData.adCreatives);
    const creativeLedger = await fetchCreativeLedger(supabase, userId, campaignId);
    if (creativeLedger.length) {
      const liveById = Object.fromEntries(
        (freshData?.adSummaries || []).map((a) => [String(a.id), {
          spend_cents: a.spend || 0,
          conversions: a.conversions || 0,
          cost_per_result_cents: a.costPerResult || 0,
          status: a.effectiveStatus,
        }]),
      );
      ctx += formatCreativeLedger(creativeLedger, liveById);
    }
    if (freshData?.adSummaries?.length) {
      ctx += await buildCreativeHistoryContext(
        supabase,
        userId,
        freshData.adSummaries.map((a) => ({
          id: a.id,
          name: a.name,
          status: a.effectiveStatus,
          spend_cents: a.spend || 0,
          conversions: a.conversions || 0,
          cost_per_result_cents: a.costPerResult || 0,
        })),
      );
    }

    const hasAnyData = freshData || health || diagnoses?.length || plan || decisions.length || checkpoints.length || learnings;
    if (!hasAnyData) ctx += "\nNote: Data still collecting. Detailed metrics appear after 48+ hours of running.";

    // Strategic framework injection — lifecycle detection + stage-specific rules.
    // The lifecycle engine is purchase-funnel-coupled (M1): for a non-ecom
    // objective it would misread the stage, so we skip it and tell the user
    // deep diagnostics for their business type are coming. The live Meta metrics
    // above (spend, cost per result, delivery, frequency) are objective-agnostic.
    if (!isEcomAnalyzerObjective(pd.objective)) {
      const label = objectiveAgnosticLabel(pd.objective);
      ctx += `\n\n[ANALYSIS]\nDeep diagnostics for ${label} campaigns are coming. For now, judge this campaign on the live metrics above: spend pacing, cost per result against your target, delivery, and frequency. Funnel and ROAS diagnostics are purchase-campaign-specific and do not apply here.`;
    } else if (freshData) {
      // Slim: no stage do/don't rules. The model reads the stage from the numbers.
      if (chatViewOf() !== "slim") ctx += fmtStrategicFramework(freshData, pd);
    } else if (hasAnyData) {
      ctx += "\n\n[STRATEGIC FRAMEWORK]\nLive metrics unavailable — analysis based on stored data only. Lifecycle stage cannot be determined without fresh Meta data.";
    }

    ctx += "\n\nRULES WHEN CAMPAIGN CONTEXT IS PRESENT:";
    ctx += "\n1. Ground every answer in the data above. Cite specific numbers.";
    ctx += "\n2. Lead with the health verdict and key issues, then actionable next steps.";
    ctx += "\n3. Be direct. The user is viewing this campaign and wants real analysis, not generic advice.";
    if (freshData) {
      ctx += "\n4. You already have CURRENT METRICS above with live data from Meta. Do NOT call analyze_ad_performance. Only call the tool if the user specifically asks for ad-level creative breakdowns.";
      if (freshData.campaignDetail) {
        ctx += "\n5. Use campaign status and budget data to assess pacing. If budget_remaining is low relative to run time, flag it.";
      }
      if (freshData.adSetSummaries?.length) {
        ctx += `\n6. Compare ad sets by CPA and ROAS to identify winners. Flag any in LEARNING or LEARNING_LIMITED phase.`;
      }
      if (freshData.dailyTrend) {
        ctx += "\n7. Use trend data to spot declining performance. Negative spend trend + rising frequency = creative fatigue. Specify the direction and numbers.";
      }
    }

    return ctx;
  } catch (err) {
    console.error("[assembleCampaignContext] Failed:", err.message);
    return "";
  }
}

// ── Strategic framework formatter ──────────────────────────────

function fmtStrategicFramework(freshData, planData) {
  try {
    const lifecycle = detectLifecycleStage(freshData, planData);
    const rules = getStageRules(lifecycle.primaryStage);

    let s = "\n\n[STRATEGIC FRAMEWORK]";
    s += `\nStage: ${lifecycle.primaryStage.toUpperCase()} — ${lifecycle.primaryEvidence}`;

    // Stage-specific do/don't rules (concise — pick top 2 each)
    if (rules.actions?.length) {
      s += "\nDo: " + rules.actions.slice(0, 2).join(". ") + ".";
    }
    if (rules.avoid?.length) {
      s += "\nDon't: " + rules.avoid.slice(0, 2).join(". ") + ".";
    }

    // Alerts for secondary signals
    if (lifecycle.alerts?.length) {
      s += "\nAlert: " + lifecycle.alerts.join(" | ");
    }

    return s;
  } catch (err) {
    console.error("[fmtStrategicFramework] Failed:", err.message);
    return "";
  }
}

// ── Shared formatters ───────────────────────────────────────────

function fmtSignal(signal) {
  if (!signal) return "—";
  return signal.status || signal.severity || JSON.stringify(signal);
}

/**
 * When the report below was written. Without it the chat repeated a 17-day-old "your account hit
 * its spending limit" as today's problem, after the owner had removed the limit (chat A/B,
 * 2026-10-09). Everything in the report is as of that date; the live sections are as of now.
 */
export function reportAgeLine(computedAt, now = Date.now()) {
  const at = Date.parse(computedAt);
  if (!Number.isFinite(at)) return "";
  const days = Math.max(0, Math.floor((now - at) / 86400000));
  const age = days === 0 ? "earlier today" : days === 1 ? "1 day ago" : `${days} days ago`;
  const date = new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `\n[THE REPORT BELOW WAS WRITTEN ${date.toUpperCase()}, ${age.toUpperCase()}] Its statuses, limits and numbers are as of then. Where the live sections of this context say something different, the live sections are true now: say what changed rather than repeating the report.\n`;
}

function fmtHealthBlock(health) {
  const slim = chatViewOf() === "slim";
  // Slim: no verdict labels, same as the analysis's own slim view. The report's verdict and body
  // below still say what Blot concluded.
  let s = slim ? "" : `Overall: ${health.composite_health?.toUpperCase() || "UNKNOWN"}\n`;
  if (!slim) s += `Signals: break-even=${fmtSignal(health.break_even_signal)}, benchmark=${fmtSignal(health.benchmark_signal)}, trajectory=${fmtSignal(health.trajectory_signal)}, funnel=${fmtSignal(health.funnel_signal)}, segment=${fmtSignal(health.segment_signal)}, creative=${fmtSignal(health.creative_signal)}\n`;
  // The actual analysis the owner is looking at on the report. fmtSignal above gives only
  // statuses; this surfaces Blot's own written read so chat can speak to the exact report
  // (verdict + the markdown body + the checks it flagged) instead of re-deriving it.
  const be = health.break_even_signal || {};
  s += reportAgeLine(health.computed_at);
  if (be.headline) s += `\nBlot's read (the verdict on screen): ${be.headline}\n`;
  if (be.body) s += `\nBlot's full analysis (the report the owner is viewing):\n${be.body}\n`;
  // The checks/questions/tasks Blot flagged now ride the analysis ledger (with status), rendered
  // by fmtLedger below — not be.advisories, which is the raw emit with no resolution state.
  // The EXACT fact sheet the analysis was built on — so when the owner clicks Next / Ask Blot
  // from a recommendation, chat reasons from the IDENTICAL grounding the analyzer used, with no
  // drift or void. Any CURRENT METRICS block elsewhere shows what's moved since (the live state).
  if (be.fact_sheet) {
    s += `\n[ANALYSIS FACT SHEET — the exact data Blot's read and recommendations above were built on. Reason from this so your answers stay consistent with the report. If a CURRENT METRICS block appears, that's the live state; flag any meaningful drift from these figures rather than silently re-deriving.]\n${JSON.stringify(slim ? slimFactsForPrompt(be.fact_sheet) : be.fact_sheet)}\n`;
  }
  // The Blot-built plan the analysis judged actual-vs-plan against — identical object the report
  // used, so chat answers "how are we tracking to the plan?" consistently instead of re-deriving.
  if (be.plan) s += fmtPlanContext(be.plan);
  return s;
}

// The Blot-built plan for chat, framed exactly like the analyzer steering so plan-vs-actual answers
// match the report: the goal is the bar, the expected cost is the realism check, break-even is a
// side check, and the flagged risks get checked against reality.
export function fmtPlanContext(plan) {
  if (!plan) return "";
  const d = (c) => (c != null ? `$${Math.round(c / 100)}` : null);
  let s = plan.built_outside_blot
    ? "\n[CAMPAIGN PLAN — built outside Blot, so no strategy or goal is on record. Below is only Blot's own thread from earlier reads.]"
    : "\n[CAMPAIGN PLAN — the strategy this campaign launched on (Blot-built), and its two numbers: the GOAL Blot aimed for and told the owner (grade against it), and the EXPECTED cost the budget was sized on (the realism check). Break-even, when shown, is the profit line and a side check, never the goal. Check whether the flagged risks came true.]";
  const head = [plan.objective && `Objective: ${plan.objective}`, plan.budget && `Budget: ${plan.budget}`].filter(Boolean).join(" | ");
  if (head) s += `\n- ${head}`;
  if (plan.product) {
    const p = plan.product;
    const bits = [p.name, d(p.price_cents), p.margin_percent != null && `${p.margin_percent}% margin`].filter(Boolean).join(", ");
    s += `\n- Product: ${bits}${plan.geo ? ` | Geo: ${plan.geo}` : ""}`;
  } else if (plan.geo) {
    s += `\n- Geo: ${plan.geo}`;
  }
  if (plan.angle) s += `\n- Angle: ${plan.angle}`;
  // Cents-precise: a click can cost 45 cents, and whole-dollar rounding would show $0.
  const dc = (c) => (c != null ? `$${(c / 100).toFixed(2)}` : null);
  if (plan.goal_cost_per_result_cents != null) {
    const roas = plan.goal_roas != null ? ` (${plan.goal_roas}x return on ad spend)` : "";
    s += `\n- Goal: ${dc(plan.goal_cost_per_result_cents)} per result${roas}${plan.goal_cost_basis ? `, from ${plan.goal_cost_basis.replace(/_/g, " ")}` : ""}`;
    if (plan.expected_cost_per_result_cents != null) {
      s += ` | Expected: ${dc(plan.expected_cost_per_result_cents)}${plan.expected_basis ? `, from ${plan.expected_basis.replace(/_/g, " ")}` : ""}`;
    }
    if (plan.goal_realistic?.cost_per_result_cents != null) {
      s += `\n- Realistic goal: ${dc(plan.goal_realistic.cost_per_result_cents)}, the best the market has shown. The goal above is break-even, below it.`;
    }
  } else if (plan.goal?.cost_per_result_cents != null) {
    // A campaign built outside Blot: the goal the owner set from the goal card.
    s += `\n- Goal: ${dc(plan.goal.cost_per_result_cents)} per result, set by the owner${plan.goal.basis === "blot_suggestion_accepted" ? " from Blot's suggestion" : ""}`;
  } else {
    s += "\n- Goal: none recorded for this campaign. Report cost per result and its trend with no bar.";
  }
  if (plan.side_check?.break_even_per_result_cents != null) {
    s += `\n- Break-even per result: ${dc(plan.side_check.break_even_per_result_cents)} (the profit line, a side check)`;
  }
  if (plan.offer) {
    const o = plan.offer;
    let line = `\n- Offer: ${o.description}`;
    if (o.new_customer_only) line += " (new customers only)";
    if (o.effective_margin_pct != null && o.base_margin_pct != null && o.effective_margin_pct !== o.base_margin_pct) {
      line += ` — trims margin ${Math.round(o.base_margin_pct)}% to ${Math.round(o.effective_margin_pct)}% (the break-even above already reflects this; weigh whether the deal, not the creative, is the constraint)`;
    }
    s += line;
  }
  if (Array.isArray(plan.audience) && plan.audience.length) {
    const aud = plan.audience.map((a) => [a.role, a.age, Array.isArray(a.geo) ? a.geo.join("/") : null].filter(Boolean).join(" ")).join("; ");
    if (aud) s += `\n- Audience: ${aud}`;
  }
  if (Array.isArray(plan.flagged_risks) && plan.flagged_risks.length) {
    s += `\n- Flagged at launch (check each against reality): ` + plan.flagged_risks.map((r) => `[${r.severity}] ${r.title}`).join("; ");
  }
  // The living plan — the thread the last analysis left. Read it forward: did the
  // watch-fors trip? what was already decided? (P7)
  const ls = plan.living_state;
  if (ls && (ls.thesis_status || ls.decided?.length || ls.watching_for?.length)) {
    if (ls.thesis_status) s += `\n- Where the plan stands: thesis ${ls.thesis_status}${ls.phase ? `, phase ${ls.phase}` : ""}`;
    if (Array.isArray(ls.decided) && ls.decided.length) {
      s += `\n- Already decided: ` + ls.decided.map((d) => d.decision).filter(Boolean).join("; ");
    }
    if (Array.isArray(ls.watching_for) && ls.watching_for.length) {
      s += `\n- Watching for (did it happen?): ` + ls.watching_for.map((w) => (w.decision ? `${w.watch} → ${w.decision}` : w.watch)).join("; ");
    }
  }
  return s + "\n";
}

function fmtDiagnoses(diagnoses) {
  let s = `\nActive issues (${diagnoses.length}):\n`;
  for (const d of diagnoses) s += `- [${d.severity}] ${d.title}${d.prescription ? ` → ${d.prescription}` : ""}\n`;
  return s;
}

function fmtEvaluations(evaluations) {
  let s = "\nTest evaluations:\n";
  for (const e of evaluations) {
    const w = e.winner_entity_id ? ` Winner: ${e.winner_entity_id} (${e.winner_reason})` : "";
    s += `- ${e.level} level: ${e.status}.${w}\n`;
  }
  return s;
}

function fmtActions(actions) {
  let s = `\nPending recommendations (${actions.length}):\n`;
  for (const a of actions) s += `- [${a.severity}] ${a.action_type} on ${a.entity_type} ${a.entity_id}: ${a.reasoning}\n`;
  return s;
}

// The non-executable ledger (checks, questions, manual tasks) with their state, so the pinned
// analyst knows what it's still waiting on — and what's already answered, so it never re-asks.
// When the owner answers/confirms/finishes one of the OPEN items, call resolve_item with action ledger.
//
// ⚠️ EACH OPEN ITEM CARRIES ITS ID. Without it, an answer given in a chat the owner did not open
// from the card had no row to land on: the tool only knew the card that opened the chat, so the
// owner answered and the card stayed open.
export function fmtLedger(ledger) {
  const open = ledger.filter((l) => l.status === "open");
  const resolved = ledger.filter((l) => l.status === "answered" || l.status === "completed");
  let s = "";
  if (open.length) {
    s += `\nOpen checks/questions Blot is waiting on (when the owner answers one, restate it and ask to save, then record with resolve_item with action ledger only after they agree — never in the same turn; pass that item's ledgerItemId unless the owner opened the chat from its card):\n`;
    for (const l of open) s += `- [${l.kind}] ${l.title}${l.detail ? `: ${l.detail}` : ""}${l.id ? ` (ledgerItemId: ${l.id})` : ""}\n`;
  }
  if (resolved.length) {
    s += `\nAlready answered or done — do NOT re-ask these:\n`;
    for (const l of resolved) {
      const what = l.answer_text || (l.fact_value != null ? String(l.fact_value) : null);
      s += `- ${l.title}${what ? ` → ${what}` : " (done)"}${l.monitor_note ? ` (monitoring: ${l.monitor_note})` : ""}\n`;
    }
  }
  return s;
}

// What each executed verb DID, in the owner's language, built from the params the
// execute route actually wrote. The legacy `action_taken` / `recommendation` columns
// are never populated by that route (it writes action_type + params), so reading them
// alone rendered every past move as "— → pending" — Blot could log what it did and
// then not see it. Those columns stay as a fallback for pre-existing rows.
function describeDecision(d) {
  const dollars = (c) => (c == null ? null : `$${(c / 100).toFixed(2)}`);
  const p = d.params || {};
  const where = p.entity_name || d.entity_id || d.entity_type || "the campaign";
  switch (d.action_type) {
    case "scale":
    case "reduce": {
      // The change_campaign with action scale tool runs BOTH directions, so `scale` rows carry real cuts
      // (verified live: a row with increase_pct -20, $77.76 → $62.21). Read the
      // direction off the numbers, never off the verb — calling a cut a raise would
      // put a false move in the record Blot reasons from.
      const fromCents = p.current_budget_cents ?? p.previous_budget_cents;
      const toCents = p.new_budget_cents;
      const down = Number.isFinite(fromCents) && Number.isFinite(toCents)
        ? toCents < fromCents
        : d.action_type === "reduce";
      const move = down ? "cut" : "raised";
      const from = dollars(fromCents);
      const to = dollars(toCents);
      return from && to ? `${move} ${where}'s budget ${from} → ${to}/day` : `${move} ${where}'s budget`;
    }
    case "revert":
      return `reverted ${where}'s budget to ${dollars(p.new_budget_cents) || "the prior level"}/day`;
    case "pause":
      return `paused ${d.entity_type || "entity"} ${where}`;
    case "archive":
      return `archived ${d.entity_type || "entity"} ${where}`;
    case "resume":
      return `resumed ${d.entity_type || "entity"} ${where}`;
    case "duplicate":
      return `duplicated ${where} into a new draft`;
    case "edit_adset":
      return `edited ${where}${p.publisher_platforms?.length ? ` (placements → ${p.publisher_platforms.join(", ")})` : ""}`;
    case "set_account_spend_cap":
      return p.remove_cap ? "removed the account spend cap" : `set the account spend cap to ${dollars(p.new_cap_cents)}`;
    case "dismissed":
      return `passed on a recommended move${p.action_type ? ` (${p.action_type})` : ""}`;
    case "add_creative": {
      // The creative memory: WHICH angle and hook went live, so a later refresh
      // doesn't re-test the same idea and can read this one's result.
      const fmt = p.media_type && p.media_type !== "image" ? `${p.media_type} ` : "";
      const bits = [
        p.angle ? `angle: ${p.angle}` : null,
        p.hook ? `hook: "${p.hook}"` : null,
        p.headline ? `headline: "${p.headline}"` : null,
      ].filter(Boolean);
      return `added a new ${fmt}creative to ${where}${bits.length ? ` (${bits.join(", ")})` : ""}`;
    }
    case "add_adset_with_creative": {
      const fmt = p.media_type && p.media_type !== "image" ? `${p.media_type} ` : "";
      const bits = [
        p.angle ? `angle: ${p.angle}` : null,
        p.hook ? `hook: "${p.hook}"` : null,
        p.new_daily_budget_cents ? `${dollars(p.new_daily_budget_cents)}/day` : null,
      ].filter(Boolean);
      return `started a new ad set "${p.new_adset_name || "new ad set"}" set up like ${where}, with a new ${fmt}creative${bits.length ? ` (${bits.join(", ")})` : ""}`;
    }
    default:
      return d.action_taken || d.recommendation || d.action_type || "—";
  }
}

/**
 * The measured result, when the outcome sweep has judged it.
 *
 * ⚠️ "IMPROVED" ALONE TEACHES NOTHING, AND "IMPROVED BY 17%" TEACHES THE WRONG THING ON ITS
 * OWN. A move that took cost per result from $120 to $100 improved by every measure here and
 * was still nowhere near a $35 goal, so a read that saw only the direction would bank it as a
 * win and recommend more of the same. The sweep now scores the gap as well, and this is where
 * the model finally sees it: how much of the distance to the bar the move actually covered, and
 * whether it got there.
 *
 * The goal half is silently dropped when the campaign committed no goal (imported, or built
 * before commitments existed), rather than rendered as an empty clause.
 */
function fmtDecisionOutcome(d) {
  if (d.error) return "FAILED (never landed on Meta)";
  if (!d.outcome) return "too early to judge";
  const pm = d.post_metrics || {};
  const delta = pm.cpa_change_pct;
  const head = typeof delta === "number"
    ? `${d.outcome} (cost per result ${delta > 0 ? "+" : ""}${Math.round(delta)}%)`
    : d.outcome;

  if (pm.reached_goal === true) return `${head}, and reached the goal`;
  if (pm.reached_goal !== false) return head;

  // Missed the goal. Say by how much, and how far the move got, because the two answer
  // different questions: one is where the campaign stands, the other is whether to do it again.
  const over = typeof pm.post_vs_goal_pct === "number" ? `still ${pm.post_vs_goal_pct}% over goal` : "still over goal";
  const closed = typeof pm.gap_closed_pct === "number" ? `, closed ${pm.gap_closed_pct}% of the gap` : "";
  return `${head}, ${over}${closed}`;
}

// The product this campaign sells, with its id. Generating an ad needs the id, not the
// name: make_ads resolves the real catalog photo from it. Without this line the model
// has no id to pass and reaches for whatever image URL is nearby (the brand logo), which
// then gets rendered AS the product.
function fmtCampaignProduct(p) {
  let s = `\n\n[THIS CAMPAIGN'S PRODUCT]\n${p.title} (product_id: ${p.id})`;
  if (p.description) s += `\n${p.description}`;
  // The owner's own record of where this product lives. Without it a campaign whose ads have
  // stopped running has no destination anywhere in context — the ad "Link URL" only prints for
  // creatives fetched live — so "how is my landing page?" could only be answered by asking the
  // owner to paste the URL of their own product page.
  if (p.product_url) {
    s += `\nIts page, from the owner's product record: ${p.product_url}`
      + "\nUse this when they ask about their landing page and no running ad gives you one."
      + " If an ad above points somewhere else, that gap is worth raising on its own: paying to"
      + " send buyers to a different page than the one selling this product is a real defect,"
      + " not a detail.";
  }
  s += "\nTo generate an ad for this product, pass this product_id to make_ads and leave product_image_urls off — its real photo is pulled server-side. Never pass the brand logo or an existing ad's image as the product image; whatever you put there is rendered as the product itself.";
  return s;
}

export function fmtDecisions(decisions, timeZone = null) {
  let s = "\n\nMoves already made on this campaign (your own record — never re-recommend one of these as if it were new, and use its result to inform the next call):";
  for (const d of decisions) {
    const date = formatDate(d.executed_at || d.created_at, timeZone);
    s += `\n- ${date}: ${describeDecision(d)} → ${fmtDecisionOutcome(d)}`;
  }
  return s;
}

function fmtCheckpoints(checkpoints) {
  let s = "\n\nCheckpoints:";
  for (const c of checkpoints) {
    const v = c.variance || {};
    const varStr = v.spend_pct != null ? ` (spend ${v.spend_pct > 0 ? "+" : ""}${v.spend_pct}%, conversions ${v.conversions_pct != null ? (v.conversions_pct > 0 ? "+" : "") + v.conversions_pct + "%" : "—"})` : "";
    s += `\n- Day ${c.checkpoint_day} (${c.checkpoint_type}): ${c.assessment || "—"}${varStr}`;
    if (c.recommendation) s += ` → ${c.recommendation}`;
  }
  return s;
}

function fmtLearnings(learnings) {
  const dollars = (c) => c != null ? `$${Math.round(c / 100)}` : null;
  let s = "\n\nProduct learnings:";
  if (learnings.winning_angles?.length) s += `\n- Winning angles: ${learnings.winning_angles.join(", ")}`;
  if (learnings.losing_angles?.length) s += `\n- Losing angles: ${learnings.losing_angles.join(", ")}`;
  if (learnings.blot_assessment) s += `\n- Assessment: ${learnings.blot_assessment}`;
  const am = learnings.actual_metrics;
  const pm = learnings.projected_metrics || {};
  if (am?.cpa_cents && pm.cpa_cents) {
    const diff = Math.round(((am.cpa_cents - pm.cpa_cents) / pm.cpa_cents) * 100);
    s += `\n- Actual CPA: ${dollars(am.cpa_cents)} vs projected ${dollars(pm.cpa_cents)} (${diff > 0 ? "+" : ""}${diff}%)`;
  }
  if (am?.roas && pm.roas) s += `\n- Actual ROAS: ${am.roas}x vs projected ${pm.roas}x`;
  return s;
}

function fmtFreshMetrics(data, timeZone = null) {
  const dollars = (c) => c != null ? `$${(c / 100).toFixed(2)}` : "—";
  const fmtDate = (d) => formatDate(d, timeZone, { month: "short", day: "numeric", year: "numeric" });
  let s = "\n\nCURRENT METRICS (live from Meta):";

  // Campaign status
  if (data.campaignDetail) {
    const cd = data.campaignDetail;
    s += `\nStatus: ${cd.effectiveStatus} | Objective: ${cd.objective}`;
    if (cd.dailyBudget) s += ` | Daily budget: ${dollars(cd.dailyBudget)}`;
    else if (cd.lifetimeBudget) s += ` | Lifetime budget: ${dollars(cd.lifetimeBudget)}`;
    if (cd.budgetRemaining != null) s += ` | Remaining: ${dollars(cd.budgetRemaining)}`;
    if (cd.bidStrategy) s += ` | Bid: ${cd.bidStrategy}`;
    const dates = [fmtDate(cd.startTime) ? `Started: ${fmtDate(cd.startTime)}` : null, fmtDate(cd.endTime) ? `Ends: ${fmtDate(cd.endTime)}` : null].filter(Boolean);
    if (dates.length) s += `\n${dates.join(" | ")}`;
    if (cd.hasIssues && cd.issuesInfo.length) s += `\nDelivery issues: ${cd.issuesInfo.join("; ")}`;
    if (cd.activityRatio) {
      const ar = cd.activityRatio;
      s += `\nActivity: ~${ar.estimatedDaysActive} days active out of ${ar.campaignAgeDays} days (${ar.pct}% activity rate)`;
      if (ar.pct < 30) s += ` — MOSTLY INACTIVE, treat as dormant`;
    }
  }

  // Lifetime + last 7 days
  if (data.lifetime) {
    const m = data.lifetime;
    s += `\n- Lifetime: ${dollars(m.spend)} spent | ${m.impressions.toLocaleString()} impr | ${m.clicks} clicks | ${m.conversions} conv`;
    if (m.roas) s += ` | ${m.roas.toFixed(2)}x ROAS`;
    s += ` | ${m.ctr.toFixed(2)}% CTR | ${dollars(m.cpc)} CPC | ${dollars(m.cpm)} CPM | ${m.frequency.toFixed(1)} freq`;
  }
  if (data.last7Days) {
    const m = data.last7Days;
    s += `\n- Last 7d: ${dollars(m.spend)} spent | ${m.impressions.toLocaleString()} impr | ${m.clicks} clicks | ${m.conversions} conv`;
    if (m.roas) s += ` | ${m.roas.toFixed(2)}x ROAS`;
    s += ` | ${m.ctr.toFixed(2)}% CTR`;
  }

  // Daily trend
  if (data.dailyTrend) {
    const dt = data.dailyTrend;
    if (dt.daysDormant != null && dt.daysDormant > 0) {
      const lastDate = dt.lastSpendDate ? fmtDate(dt.lastSpendDate) : "unknown";
      s += `\n- DORMANT: ${dt.daysDormant} days since last activity (last spend: ${lastDate}). Learning phase is RESET.`;
    } else if (dt.periodDays > 0) {
      s += `\n- Trend (${dt.periodDays}d): active | ${dt.daysWithSpend}/${dt.periodDays} days spending`;
      if (dt.spendTrendPct != null) s += ` | spend trend: ${dt.spendTrendPct > 0 ? "+" : ""}${dt.spendTrendPct}%`;
      s += ` | avg daily: ${dollars(dt.recentAvgDailySpend)}`;
      if (dt.frequencyRecent > 0) s += ` | freq recent: ${dt.frequencyRecent} vs prior: ${dt.frequencyPrior}`;
    }
  }

  // Ad set summaries
  if (data.adSetSummaries?.length) {
    s += `\n\nAD SETS (${data.adSetSummaries.length}):`;
    for (const as of data.adSetSummaries) {
      let line = `\n- ${as.name}${as.id ? ` [id: ${as.id}]` : ""}: ${as.effectiveStatus}`;
      if (as.isLearning) line += ` [LEARNING]`;
      else if (as.learningStatus === "LEARNING_LIMITED") line += ` [LIMITED]`;
      if (as.dailyBudget) line += ` | ${dollars(as.dailyBudget)}/d`;
      else if (as.lifetimeBudget) line += ` | ${dollars(as.lifetimeBudget)} lifetime`;
      line += ` | spend: ${dollars(as.spend)} | conv: ${as.conversions}`;
      if (as.costPerResult) line += ` | CPA: ${dollars(as.costPerResult)}`;
      if (as.roas) line += ` | ROAS: ${typeof as.roas === "number" ? as.roas.toFixed(2) : as.roas}x`;
      line += ` | CTR: ${as.ctr.toFixed(2)}%`;
      if (as.targeting) line += ` | ${as.targeting}`;
      s += line;
    }
  }

  // Ad summaries
  if (data.adSummaries?.length) {
    s += `\n\nADS (${data.adSummaries.length}):`;
    for (const ad of data.adSummaries) {
      let line = `\n- ${ad.name}: ${ad.effectiveStatus} | ${ad.format}`;
      if (ad.headline) line += ` | "${ad.headline}"`;
      line += ` | spend: ${dollars(ad.spend)} | ${ad.impressions.toLocaleString()} impr | ${ad.clicks} clicks | ${ad.ctr.toFixed(2)}% CTR`;
      if (ad.conversions) line += ` | ${ad.conversions} conv`;
      if (ad.costPerResult) line += ` | CPA: ${dollars(ad.costPerResult)}`;
      if (ad.qualityRanking) line += ` | quality: ${ad.qualityRanking}`;
      s += line;
    }
  }

  // Which of each ad's wordings Meta actually served. Sits under the ads because
  // it is one level below them: same picture, same audience, different words.
  s += formatWordingResults(data.wordingResults);

  if (!data.lifetime && !data.last7Days && !data.campaignDetail) {
    s += "\n- No metrics available yet.";
  }
  return s;
}
