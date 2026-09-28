import { describe, it, expect } from "vitest";
import { buildCommitment, withCommitment, readCommitment, repriceCommitment, currentSettings } from "../planCommitment";
import { buildPlanSummary } from "@/services/analysis/onDemand/planSummary";

/**
 * The commitment is the fix for a measured failure: on live plan 2e25b242 there were FOUR costs
 * per result, and the three the analyzer could see were all the wrong one. The goal Blot argued
 * for and told the owner ($61.70, from the account's own delivery) never left the conversation,
 * so the read graded the campaign against a WordStream category benchmark ($94.12) that Blot had
 * explicitly argued against — and the question the campaign was built to answer was never asked
 * again.
 *
 * These pin the whole path: strategy → commitment → plan_data → what the analyzer is handed.
 */
const STRATEGY = {
  goal_cost_per_result_cents: 6170,
  goal_cost_basis: "account_delivery",
  goal_cost_why: "This account's own ads have delivered leads at $61.70 across both campaigns.",
  test_plan: { question: "Which reason to buy pulls harder: hand the Meta job over, or it knows your brand?", compares: "angles" },
  duration_days: 30,
  duration_why: "A month at $50 a day buys enough leads to read each angle.",
  watch_plan: [
    { stretch: "the first few days", watch: "Cost per lead against the goal", triggers: [{ kind: "delivery", condition: "spend under $35 a day for two days", action: "I'll ask you to approve a budget change" }] },
  ],
  fix_before_launch: [{ problem: "The pixel has never fired a Lead event.", fix: "Add the event to the signup button." }],
  still_open: [{ missing: "the trial-to-paid rate", changes: "It decides whether a $61.70 lead can ever pay", send: "tell me the share that convert" }],
};
const MATH = {
  sides_compared: 3, results_per_side: 8, min_results_per_ad: 25,
  results_over_window: 24, break_even_per_result_cents: 1106,
};

describe("buildCommitment", () => {
  it("carries the goal, its basis, the test question and the window", () => {
    const c = buildCommitment({ strategy: STRATEGY, math: MATH, nowIso: "2026-09-21T00:00:00.000Z", versionN: 2 });
    expect(c.goal_cost_per_result_cents).toBe(6170);
    expect(c.goal_cost_basis).toBe("account_delivery");
    expect(c.goal_cost_why).toContain("$61.70");
    expect(c.test.question).toContain("Which reason to buy");
    // What answering it takes, so a read can say "not readable yet" with the number behind it.
    expect(c.test).toMatchObject({ compares: "angles", sides_compared: 3, results_per_side_expected: 8, results_to_call: 25 });
    expect(c).toMatchObject({ duration_days: 30, expected_results_over_window: 24, break_even_per_result_cents: 1106, version_n: 2 });
    expect(c.watch_plan[0].triggers[0].condition).toBe("spend under $35 a day for two days");
    expect(c.fix_before_launch[0].problem).toContain("pixel");
    expect(c.still_open[0].missing).toBe("the trial-to-paid rate");
  });

  it("refuses to write a commitment with no goal in it", () => {
    // An empty commitment reads to every consumer as "a commitment exists and says nothing",
    // which is worse than its absence — the read would grade against null instead of saying
    // plainly that nobody recorded what this campaign was for.
    expect(buildCommitment({ strategy: { ...STRATEGY, goal_cost_per_result_cents: null }, math: MATH })).toBeNull();
    expect(buildCommitment({ strategy: { ...STRATEGY, goal_cost_per_result_cents: 0 }, math: MATH })).toBeNull();
    expect(buildCommitment({})).toBeNull();
  });

  it("survives a strategy with no math and no optional sections", () => {
    const c = buildCommitment({ strategy: { goal_cost_per_result_cents: 4000 } });
    expect(c.goal_cost_per_result_cents).toBe(4000);
    expect(c.test.question).toBeNull();
    expect(c.test.results_to_call).toBeNull();
    expect(c.watch_plan).toEqual([]);
    expect(c.fix_before_launch).toEqual([]);
  });
});

describe("withCommitment", () => {
  it("is a no-op when the same strategy is rebuilt, so a retry does not churn the row", () => {
    const c = buildCommitment({ strategy: STRATEGY, math: MATH });
    const once = withCommitment({ objective: "LEADS" }, c);
    // Same reference back = the caller can skip the DB write entirely.
    expect(withCommitment(once, buildCommitment({ strategy: STRATEGY, math: MATH }))).toBe(once);
  });

  it("supersedes rather than overwrites, so a mid-flight change keeps what was first promised", () => {
    const first = withCommitment({ objective: "LEADS" }, buildCommitment({ strategy: STRATEGY, math: MATH }));
    const revised = withCommitment(first, buildCommitment({
      strategy: { ...STRATEGY, goal_cost_per_result_cents: 4000 }, math: MATH,
    }));
    expect(revised.commitment.goal_cost_per_result_cents).toBe(4000);
    expect(revised.commitment.superseded).toHaveLength(1);
    expect(revised.commitment.superseded[0].goal_cost_per_result_cents).toBe(6170);
    // And the chain does not nest — a superseded entry carries no superseded of its own.
    expect(revised.commitment.superseded[0].superseded).toBeUndefined();
    expect(readCommitment(revised).superseded_count).toBe(1);
  });

  it("leaves the rest of plan_data alone", () => {
    const pd = { objective: "LEADS", daily_budget_cents: 5000, living_state: { phase: "learning" } };
    const next = withCommitment(pd, buildCommitment({ strategy: STRATEGY, math: MATH }));
    expect(next.objective).toBe("LEADS");
    expect(next.living_state).toEqual({ phase: "learning" });
    expect(pd.commitment).toBeUndefined(); // pure — the input is untouched
  });
});

describe("readCommitment", () => {
  it("returns null for a plan built before commitments existed", () => {
    expect(readCommitment({ objective: "LEADS" })).toBeNull();
    expect(readCommitment(null)).toBeNull();
    // A stored commitment whose goal did not survive is not a commitment either.
    expect(readCommitment({ commitment: { version: 1, test: { question: "q" } } })).toBeNull();
  });
});

describe("the analyzer's plan block", () => {
  const planData = withCommitment(
    { objective: "LEADS", daily_budget_cents: 5000, break_even_cpa_cents: 4425, expected_cpa_cents: 9412, expected_cpa_source: "WordStream 2025" },
    buildCommitment({ strategy: STRATEGY, math: MATH }),
  );

  it("hands the read the goal Blot committed to, not just the category projection", () => {
    const summary = buildPlanSummary(planData);
    expect(summary.commitment.goal_cost_per_result_cents).toBe(6170);
    expect(summary.commitment.test.question).toContain("Which reason to buy");
    // ⚠️ THE GOAL LEADS THE FORECAST. The projection stays, one field lower, because it explains
    // gaps — but grading on it marked Blot correct for missing a number it argued against.
    expect(summary.forecast.goal_cost_per_result_cents).toBe(6170);
    expect(summary.forecast.goal_cost_basis).toBe("account_delivery");
    expect(summary.forecast.expected_results_over_window).toBe(24);
    expect(summary.forecast.window_days).toBe(30);
    expect(Object.keys(summary.forecast)[0]).toBe("goal_cost_per_result_cents");
    // The pipeline's own break-even and projection never reach the read: one goal, one expected.
    expect(summary).not.toHaveProperty("break_even_cpa_cents");
    expect(summary).not.toHaveProperty("expected_cpa_cents");
  });

  it("still produces a forecast for a plan that has a commitment but no predictions", () => {
    // readForecast used to return null without `predictions` or a verdict, which would have
    // thrown the goal away again on exactly the plans that carry one and nothing else.
    const summary = buildPlanSummary({ objective: "LEADS", commitment: planData.commitment });
    expect(summary.forecast).not.toBeNull();
    expect(summary.forecast.goal_cost_per_result_cents).toBe(6170);
    expect(summary.forecast).not.toHaveProperty("projected_results");
  });

  it("says nothing about a goal on a plan that never recorded one, and borrows no projection", () => {
    const summary = buildPlanSummary({ objective: "LEADS", break_even_cpa_cents: 4425, predictions: { projectedConversions: 16, totalSpendCents: 150000 } });
    expect(summary.commitment).toBeNull();
    expect(summary.forecast).toBeNull();
    expect(summary.goal_cost_per_result_cents).toBeNull();
  });
});

/**
 * Owner's rule, 2026-09-21: "Blot should take into consideration any changes and reevaluate with
 * the new settings." The line these pin is WHICH half re-evaluates. The volumes were arithmetic
 * about a budget and go stale when the budget does; the goal is a market price and does not.
 * A bar that drifts with the data is one Blot can never miss.
 */
describe("re-evaluating against the settings the campaign is actually on", () => {
  const committed = buildCommitment({ strategy: STRATEGY, math: { ...MATH, ad_count: 3, angle_count: 3 } });

  it("records what the promise was sized on, and writes null for what it could not read", () => {
    // null, never undefined: `repriceCommitment` treats a null on EITHER side as "cannot tell"
    // and refuses to call it a change, which is what stops older plan shapes reporting phantom
    // drift on every read. A missing key would compare the same way, but only by accident.
    expect(committed.settings).toMatchObject({
      duration_days: 30, ad_count: 3, angle_count: 3,
      daily_budget_cents: null, objective: null, audience_mode: null, geo_scope: null,
    });
  });

  it("re-derives the volume at the new budget and leaves the goal alone", () => {
    const c = readCommitment(withCommitment({}, buildCommitment({
      strategy: { ...STRATEGY, daily_budget_cents: 5000, objective: "LEADS", audience: { mode: "advantage_plus" } },
      math: { ...MATH, ad_count: 3, angle_count: 3 },
    })));
    // The owner halved it in Ads Manager: $50/day for 30 days became $25/day.
    const r = repriceCommitment(c, { ...c.settings, daily_budget_cents: 2500 });
    expect(r.changed).toEqual([
      { field: "daily_budget_cents", from: 5000, to: 2500, moves: "how much data the window buys" },
    ]);
    // 2500 x 30 / 6170 = 12 results, against the 24 the plan promised.
    expect(r.at_current_settings.results_over_window).toBe(12);
    expect(r.at_current_settings.was_results_over_window).toBe(24);
    // ⚠️ The goal is untouched. Re-basing it so the campaign looks on track is the failure mode.
    expect(c.goal_cost_per_result_cents).toBe(6170);
    expect(r.goal_cost_per_result_cents).toBeUndefined();
    expect(r.goal_basis_may_not_hold).toBeUndefined(); // a budget change does not invalidate evidence
  });

  it("flags when a change puts the goal's EVIDENCE out of date, without deciding it", () => {
    // Through the real path: the baseline is what the BUILD shipped, captured by currentSettings
    // on the emitted plan — which is also what the read compares against, so both sides speak the
    // same shape. (The strategy-only fallback writes geo_scope null on purpose: it has no
    // comparable value, and a null on either side means "cannot tell", never "it moved".)
    const c = readCommitment(withCommitment({}, buildCommitment({
      strategy: STRATEGY,
      math: MATH,
      builtSettings: currentSettings(
        { daily_budget_cents: 5000, schedule: { duration_days: 30 }, objective: "LEADS", geo: { countries: ["US"] } },
        { adCount: 3, angleCount: 3 },
      ),
    })));
    expect(c.settings.geo_scope).toBeTruthy(); // a real, comparable value
    const r = repriceCommitment(c, { ...c.settings, geo_scope: "Canada", objective: "SALES" });
    expect(r.goal_basis_may_not_hold.sort()).toEqual(["geo_scope", "objective"]);
    expect(r.goal_cost_basis).toBe("account_delivery"); // so the read can say what it rested on
    // Still a flag, not a verdict — no new goal is proposed here.
    expect(r.at_current_settings.results_over_window).toBeTruthy();
  });

  it("stays silent on a campaign still running as planned", () => {
    const c = readCommitment(withCommitment({}, buildCommitment({
      strategy: { ...STRATEGY, daily_budget_cents: 5000 }, math: MATH,
    })));
    const r = repriceCommitment(c, c.settings);
    expect(r.changed).toEqual([]);
    // Absent entirely, so its PRESENCE is the finding and no read has to check an empty object.
    expect(r.at_current_settings).toBeUndefined();
    expect(buildPlanSummary(withCommitment({ objective: "LEADS", daily_budget_cents: 5000, schedule: { duration_days: 30 } },
      buildCommitment({ strategy: { ...STRATEGY, daily_budget_cents: 5000 }, math: MATH }))).commitment.since_launch).toBeUndefined();
  });

  it("does not read an unknown current value as a change", () => {
    // Plan shapes store these in different places; "we could not tell" must never become
    // "it moved to nothing", or every older plan reports phantom drift on every read.
    const c = readCommitment(withCommitment({}, buildCommitment({
      strategy: { ...STRATEGY, daily_budget_cents: 5000 }, math: MATH,
    })));
    expect(repriceCommitment(c, { ...c.settings, daily_budget_cents: null, objective: null }).changed).toEqual([]);
  });
});
