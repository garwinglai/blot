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
import { fetchFreshCampaignData } from "./fetchFreshData";

// ── Health-only context (existing) ──────────────────────────────

export async function buildCampaignContext(supabase, userId, campaignId) {
  try {
    const dataMap = await fetchCampaignHealthData(supabase, userId, [campaignId]);
    const { health, diagnoses, actions, evaluations } = dataMap[campaignId] || {};

    if (!health && !diagnoses?.length && !actions?.length) {
      return "\n[CAMPAIGN HEALTH] Data still collecting — scores appear after 48 hours of running.\n";
    }

    let context = "\n[CAMPAIGN HEALTH]\n";
    if (health) context += fmtHealthBlock(health);
    if (diagnoses?.length) context += fmtDiagnoses(diagnoses);
    if (evaluations?.length) context += fmtEvaluations(evaluations);
    if (actions?.length) context += fmtActions(actions);
    return context;
  } catch (err) {
    console.error("[buildCampaignContext] Failed:", err.message);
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
 * @returns {Promise<string>} Formatted context block or empty string
 */
export async function assembleCampaignContext(supabase, userId, campaignId, accessToken = null) {
  try {
    // campaignId may be a UUID (DB campaigns table) or a numeric Meta campaign ID
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaignId);
    const { data: campaign } = isUuid
      ? await supabase.from("campaigns").select("id, name, status, source, meta_campaign_id, product_id").eq("id", campaignId).single()
      : await supabase.from("campaigns").select("id, name, status, source, meta_campaign_id, product_id").eq("meta_campaign_id", campaignId).single();

    if (!campaign) return "";

    const metaId = campaign.meta_campaign_id;

    // Parallel fetch all related data (DB + optional fresh Meta metrics)
    const [planResult, healthData, decisionResult, learningsResult, checkpointResult, freshData] = await Promise.all([
      supabase.from("campaign_plans")
        .select("id, status, plan_data")
        .eq("campaign_entity_id", campaign.id)
        .order("created_at", { ascending: false })
        .limit(1).maybeSingle(),
      metaId ? fetchCampaignHealthData(supabase, userId, [metaId]) : Promise.resolve({}),
      metaId
        ? supabase.from("decision_log")
            .select("recommendation, action_taken, outcome, created_at")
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
    ]);

    const plan = planResult?.data;
    const pd = plan?.plan_data || {};
    const { health, diagnoses, actions, evaluations } = metaId ? (healthData[metaId] || {}) : {};
    const decisions = decisionResult?.data || [];
    const learnings = learningsResult?.data || null;
    const checkpoints = checkpointResult?.data || [];

    // Build formatted context block
    let ctx = `\n\n[CAMPAIGN CONTEXT: ${campaign.name}]`;
    ctx += `\nStatus: ${campaign.status} | Source: ${campaign.source}`;
    if (metaId) ctx += ` | Meta ID: ${metaId}`;

    if (freshData) ctx += fmtFreshMetrics(freshData);
    if (pd.campaign_name) ctx += fmtPlanBlock(pd);
    if (health) ctx += `\n\nHEALTH: ${health.composite_health?.toUpperCase() || "UNKNOWN"}\n` + fmtHealthBlock(health);
    if (diagnoses?.length) ctx += fmtDiagnoses(diagnoses);
    if (evaluations?.length) ctx += fmtEvaluations(evaluations);
    if (actions?.length) ctx += fmtActions(actions);
    if (decisions.length) ctx += fmtDecisions(decisions);
    if (checkpoints.length) ctx += fmtCheckpoints(checkpoints);
    if (learnings) ctx += fmtLearnings(learnings);

    const hasAnyData = freshData || health || diagnoses?.length || plan || decisions.length || checkpoints.length || learnings;
    if (!hasAnyData) ctx += "\nNote: Data still collecting. Detailed metrics appear after 48+ hours of running.";

    ctx += "\n\nRULES WHEN CAMPAIGN CONTEXT IS PRESENT:";
    ctx += "\n1. Ground every answer in the data above. Cite specific numbers.";
    ctx += "\n2. Lead with the health verdict and key issues, then actionable next steps.";
    ctx += "\n3. Be direct. The user is viewing this campaign and wants real analysis, not generic advice.";
    if (freshData) {
      ctx += "\n4. You already have CURRENT METRICS above with live data from Meta. Do NOT call analyze_ad_performance. Only call the tool if the user specifically asks for ad-level creative breakdowns.";
      if (freshData.campaignDetail) {
        ctx += "\n5. Use campaign status and budget data to assess pacing. If budget_remaining is low relative to run time, flag it.";
        ctx += "\n6. If campaign is PAUSED or dormant, note days since last activity and that Meta resets the learning phase after ~7 days of inactivity. Restarting means 3-5 days of higher CPAs while it re-learns.";
      }
      if (freshData.adSetSummaries?.length) {
        ctx += `\n7. Compare ad sets by CPA and ROAS to identify winners. Flag any in LEARNING or LEARNING_LIMITED phase.`;
      }
      if (freshData.dailyTrend) {
        ctx += "\n8. Use trend data to spot declining performance. Negative spend trend + rising frequency = creative fatigue. Specify the direction and numbers.";
      }
    }

    return ctx;
  } catch (err) {
    console.error("[assembleCampaignContext] Failed:", err.message);
    return "";
  }
}

// ── Shared formatters ───────────────────────────────────────────

function fmtSignal(signal) {
  if (!signal) return "—";
  return signal.status || signal.severity || JSON.stringify(signal);
}

function fmtHealthBlock(health) {
  let s = `Overall: ${health.composite_health?.toUpperCase() || "UNKNOWN"}\n`;
  s += `Signals: break-even=${fmtSignal(health.break_even_signal)}, benchmark=${fmtSignal(health.benchmark_signal)}, trajectory=${fmtSignal(health.trajectory_signal)}, funnel=${fmtSignal(health.funnel_signal)}, segment=${fmtSignal(health.segment_signal)}, creative=${fmtSignal(health.creative_signal)}\n`;
  return s;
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

function fmtPlanBlock(pd) {
  const dollars = (c) => c != null ? `$${Math.round(c / 100)}` : null;
  let s = "\n\nPLAN:";
  s += `\n- Objective: ${pd.objective || "—"}`;
  s += `\n- Budget: ${pd.budget_display || "—"}`;
  s += `\n- Audience: ${pd.audience?.description || pd.audience?.type || "—"}`;
  if (pd.aov_cents) s += `\n- Product price: ${dollars(pd.aov_cents)}`;
  if (pd.success_metrics?.target_roas) s += `\n- Target ROAS: ${pd.success_metrics.target_roas}x`;
  if (pd.success_metrics?.target_cpa_cents) s += `\n- Target CPA: ${dollars(pd.success_metrics.target_cpa_cents)}`;
  const p = pd.predictions;
  if (p) {
    s += `\n- Verdict: ${p.verdict} (${p.gapPct >= 0 ? "+" : ""}${p.gapPct}% vs break-even)`;
    s += `\n- Projected ROAS: ${p.projectedRoas}x | Break-even: ${p.breakEvenRoas}x`;
  }
  return s;
}

function fmtDecisions(decisions) {
  let s = "\n\nRecent decisions:";
  for (const d of decisions) {
    const date = new Date(d.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
    s += `\n- ${date}: ${d.action_taken || d.recommendation || "—"} → ${d.outcome || "pending"}`;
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

function fmtFreshMetrics(data) {
  const dollars = (c) => c != null ? `$${(c / 100).toFixed(2)}` : "—";
  const fmtDate = (d) => d ? new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : null;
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
      let line = `\n- ${as.name}: ${as.effectiveStatus}`;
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

  if (!data.lifetime && !data.last7Days && !data.campaignDetail) {
    s += "\n- No metrics available yet.";
  }
  return s;
}
