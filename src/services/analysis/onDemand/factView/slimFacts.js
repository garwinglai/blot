/**
 * The SLIM fact view: the same facts, shown to the model as measurements instead of conclusions.
 *
 * Round 5 (2026-10-08) planted two problems into real history and both reads missed them for
 * days. The numbers were not the problem; what we put around them was. A campaign that had spent
 * nothing for two days arrived labelled `status: ok`, `campaign_state: live`, `delivering_now:
 * true`, and the day-by-day series that would have shown $0, $0 was removed before the call.
 * Sales that stopped recording arrived under `trust: "reliable"`, and the read repeated it.
 *
 * So this view keeps every number (code still does the arithmetic: costs, ratios, counterfactuals,
 * the learning-pace math, the chi-square) and drops our verdicts on them: the state labels, the
 * true/false grades, the duplicate trend views. It adds the daily series back with every missing
 * day filled as zero, because Meta returns no row for a day with no delivery.
 *
 * Built on top of leanFactsForPrompt, so the click-rate naming fix there still applies.
 */

import { slimAdSets, slimAds } from "./slimEntities";

const omit = (o, keys) => (o ? Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k))) : o);
const addDay = (iso, n) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Every day from the first row to yesterday, a day Meta did not return written as zero. */
export function zeroFilledDaily(series, yesterday) {
  const rows = [...(series || [])].sort((a, b) => a.date.localeCompare(b.date));
  if (!rows.length) return [];
  const byDate = new Map(rows.map((r) => [r.date, r]));
  const last = yesterday && yesterday > rows.at(-1).date ? yesterday : rows.at(-1).date;
  const out = [];
  for (let d = rows[0].date; d <= last; d = addDay(d, 1)) {
    out.push(byDate.get(d) || { date: d, spend_cents: 0, impressions: 0, clicks: 0, results: 0, roas: 0 });
  }
  return out;
}

const ECONOMICS_VERDICTS = ["beats_goal", "profitable", "margin_known", "low_confidence", "revenue"];

export function slimFactsForPrompt(lean, { yesterday = null } = {}) {
  const f = lean || {};
  const { ads, ads_without_spend_in_window } = slimAds(f.ads);
  return {
    objective: f.objective_profile,
    window: f.window,
    meta_status: f.detail?.effectiveStatus ?? null,
    meta_issues: f.detail?.issuesInfo?.length ? f.detail.issuesInfo : undefined,
    budget: omit(f.detail, ["effectiveStatus", "objective", "issuesInfo", "activityRatio", "spendCapReached"]),
    account: f.account,
    optimization: omit(f.optimization, ["destination_code"]),
    last_delivery_date: f.recency?.last_delivery_date ?? null,
    daily: zeroFilledDaily(f.daily_series, yesterday),
    snapshots: f.snapshots,
    today_so_far: f.today,
    campaign: f.campaign,
    economics: omit(f.economics, ECONOMICS_VERDICTS),
    week_over_week: omit(f.metric_trends, ["settling_note"]),
    // Which step sits furthest below this account's own norm is arithmetic on its history, so it
    // stays, under a name that says what it measures rather than calling it "the bottleneck".
    funnel: f.funnel ? { ...omit(f.funnel, ["bottleneck"]), largest_shortfall_vs_account_norm: f.funnel.bottleneck ?? null } : f.funnel,
    funnel_vs_plan: f.funnel_vs_plan,
    results_needed: f.significance?.projection,
    benchmarks: {
      account_history: f.benchmark?.bands ?? null,
      industry: f.benchmarks ? { basis: f.benchmarks.basis_label, metrics: f.benchmarks.metrics } : null,
      result_rate: f.result_rate_benchmark ?? null,
    },
    // `state` stays: "event_never_fires" or "pixel_silent" is a fact about the pixel. `trust` is our
    // grade of the numbers, and `fix` is advice; the read decides both.
    measurement: omit(f.measurement, ["trust", "fix"]),
    plausibility: f.plausibility,
    operational: f.operational,
    ad_sets: slimAdSets(f.ad_sets),
    ads,
    ads_without_spend_in_window,
    ad_winners: f.ad_winners,
    creative_weeks: f.creative_portfolio?.trajectory,
    creative_dates: f.creative_portfolio ? { newest: f.creative_portfolio.newest_creative_date, oldest: f.creative_portfolio.oldest_creative_date } : undefined,
    ad_wordings: f.ad_wordings,
    segments: f.segments,
    page_speed: f.page_speed ? { url: f.page_speed.url, paid: f.page_speed.paid, arrival: f.page_speed.arrival, measured_at: f.page_speed.measured_at } : undefined,
  };
}
