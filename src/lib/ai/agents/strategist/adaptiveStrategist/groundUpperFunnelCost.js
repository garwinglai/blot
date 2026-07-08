/**
 * groundUpperFunnelResultCost — the upper-funnel equivalent of the sales
 * budget cascade's expected-CPA grounding.
 *
 * Upper-funnel objectives (Traffic / Engagement / Awareness) have no conversion
 * value, so there is no break-even or target CPA. Their launch "bar" is the
 * expected COST PER RESULT — what a click / engagement / reach is projected to
 * cost. buildUpperFunnelPlan accepts that as an input and, from it, projects
 * weekly volume; it never invents one (defaults null → "baseline TBD").
 *
 * This grounds that cost the SAME honest way the rest of the pipeline grounds
 * numbers: from the cited funnelEstimator (CPM + CTR ranges, real sources), not
 * a hardcoded guess. Cost per click = CPM / clicks-per-1000-impressions, where
 * clicks-per-1000 = 1000 × (CTR% / 100) = 10 × CTR%.
 *
 *   TRAFFIC  → result is a link click; cost-per-click is exactly this math.
 *   AWARENESS / ENGAGEMENT → the result is reach or a post engagement, which
 *     CPM + CTR cannot convert to without fabricating a frequency or
 *     engagement rate. We deliberately DO NOT invent one — the cost stays null
 *     and the plan/analysis treat that as an honest "no baseline yet" (a short
 *     test grounds it from real delivery). Same discipline as the analyzer's
 *     resolveBenchmarks: only a number we can stand behind gets surfaced.
 *
 * Best-effort: any decline / missing metric / thrown error returns null so the
 * build never blocks on it — a null bar is a valid, honest plan.
 *
 * @returns {Promise<{ cents:number, confidence:string, source:string|null }|null>}
 */
import { funnelEstimator } from "@/lib/ai/agents/strategist/funnelEstimator";
import { isUpperFunnelObjective } from "@/lib/ads/business/objectiveMapping";

// Objective → the optimization event the funnelEstimator should reason about.
// Only TRAFFIC maps to a click cost we can derive from CPM + CTR.
const CLICK_COST_OBJECTIVES = new Set(["OUTCOME_TRAFFIC", "TRAFFIC"]);

export async function groundUpperFunnelResultCost({
  objective,
  contextSnapshot,
  builderInput,
  isoDate = null,
  estimator = funnelEstimator,
}) {
  if (!isUpperFunnelObjective(objective)) return null;
  // Only click-cost objectives can be grounded from CPM + CTR. Reach and
  // engagement have no cited conversion from these two metrics — leave null.
  if (!CLICK_COST_OBJECTIVES.has(String(objective).toUpperCase())) return null;

  const industry = contextSnapshot?.business?.industry || null;
  if (!industry) return null;

  const pf = builderInput?.product_focus || {};
  try {
    const est = await estimator({
      product: {
        industry,
        aov_cents: pf.aov_cents ?? pf.price_cents ?? null,
        margin_pct: pf.margin_percent ?? null,
        price_cents: pf.price_cents ?? null,
      },
      intent: {
        planned_audience_role: "all",
        planned_optimization_event: "LINK_CLICKS",
        planned_daily_budget_cents:
          builderInput?.budget?.daily_budget_cents ?? null,
        current_iso_date: isoDate,
      },
      // Reach + click cost only need CPM + CTR; skip the CVR estimate.
      metrics: ["cpm", "ctr"],
    });
    if (!est || est.declined) return null;

    const cpmCents = est.cpm_cents?.mid > 0 ? est.cpm_cents.mid : null;
    const ctrPct = est.ctr_pct?.mid > 0 ? est.ctr_pct.mid : null;
    if (cpmCents == null || ctrPct == null) return null;

    // clicks per 1000 impressions = 10 × CTR%. Cost per click = CPM / that.
    const clicksPer1000 = 10 * ctrPct;
    if (!(clicksPer1000 > 0)) return null;
    const cents = Math.round(cpmCents / clicksPer1000);
    if (!(cents > 0)) return null;

    // Confidence is the weaker of the two inputs (a chain is only as sound as
    // its softest link); source cites both metrics' publishers.
    const rank = { high: 3, moderate: 2, low: 1 };
    const cpmConf = est.cpm_cents?.confidence || "low";
    const ctrConf = est.ctr_pct?.confidence || "low";
    const confidence = rank[cpmConf] <= rank[ctrConf] ? cpmConf : ctrConf;
    const srcLabel = (m) => {
      const s = m?.sources?.[0];
      return s ? (s.year ? `${s.name} (${s.year})` : s.name) : null;
    };
    const sources = [...new Set([srcLabel(est.cpm_cents), srcLabel(est.ctr_pct)].filter(Boolean))];

    return {
      cents,
      confidence,
      source: sources.length ? sources.join(", ") : null,
    };
  } catch (err) {
    console.warn("[adaptiveStrategist] upper-funnel cost grounding failed:", err?.message);
    return null;
  }
}
