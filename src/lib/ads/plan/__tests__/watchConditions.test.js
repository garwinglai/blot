import { describe, it, expect } from "vitest";
import { deriveWatchConditions, evaluateWatchTriggers } from "../watchConditions";

// A live, healthy conversion snapshot — nothing should trip.
const healthySnapshot = {
  campaign_state: "live",
  spend_cents_lifetime: 40000,
  spend_cents_7d: 20000,
  results_lifetime: 30,
  results_7d: 15,
  result_cost_cents_7d: 1333, // ~$13, under a $50 break-even
  frequency_recent: 1.6,
  days_running: 10,
  days_since_delivery: 0,
  conversions_sufficient: true,
};

describe("deriveWatchConditions", () => {
  it("returns [] for an unknown objective", () => {
    expect(deriveWatchConditions({})).toEqual([]);
    expect(deriveWatchConditions({ objective: null })).toEqual([]);
  });

  /**
   * ⚠️ THE ROW AN UNPRICED LEAD CAMPAIGN USED TO LOSE. Blot no longer guesses a close rate or a
   * lifetime value (owner's rule, 2026-09-21), so a LEADS plan where nobody said what share of
   * leads close has NO per-lead break-even — and this emitted no cost row at all, on the
   * Monitoring page and in the living_state seed both. The goal needs no close rate, so it is the
   * bar, and the copy says goal rather than break-even because those are different claims.
   */
  it("watches an unpriced lead campaign against its goal, and says it is a goal", () => {
    const c = deriveWatchConditions({ objective: "LEADS", breakEvenCpaCents: null, goalCostPerResultCents: 9412 });
    const byKey = Object.fromEntries(c.map((x) => [x.key, x]));
    expect(byKey.break_even).toBeDefined();
    expect(byKey.break_even.watch).toContain("$94.12 goal");
    expect(byKey.break_even.watch).not.toContain("break-even");
    expect(byKey.break_even.trigger).toMatchObject({ type: "cost_per_result_above", value: 9412 });
    // ⚠️ It must NOT claim the economics are failing — nobody has priced a lead. It asks instead.
    expect(byKey.break_even.decision).not.toContain("economics are not clearing");
    expect(byKey.break_even.decision).toContain("share of leads become paying customers");
    // And the breakage bar scales off the goal, not the bare $50 floor: 3 x $94.12.
    expect(byKey.no_conversions.trigger.value).toBe(28236);
  });

  it("prefers a real break-even to the goal, and then says break-even", () => {
    // The owner gave a close rate, so there IS a profit line and it outranks the plan's target.
    const c = deriveWatchConditions({ objective: "LEADS", breakEvenCpaCents: 1106, goalCostPerResultCents: 9412 });
    const be = c.find((x) => x.key === "break_even");
    expect(be.watch).toContain("$11.06 break-even");
    expect(be.trigger.value).toBe(1106);
    expect(be.decision).toContain("economics are not clearing");
  });

  it("still says nothing about cost when neither a break-even nor a goal exists", () => {
    // Silence beats inventing a bar. The other conditions still stand on their own.
    const c = deriveWatchConditions({ objective: "LEADS" });
    expect(c.find((x) => x.key === "break_even")).toBeUndefined();
    expect(c.find((x) => x.key === "no_conversions").trigger.value).toBe(5000);
  });

  it("conversion: break-even + no-conversions + anomaly + dormant, each with a trigger", () => {
    // No end_date / budget in this input, so deadline + budget_pace aren't added;
    // metric_anomaly + dormant are the always-on universals.
    const c = deriveWatchConditions({ objective: "OUTCOME_SALES", breakEvenCpaCents: 5000 });
    const byKey = Object.fromEntries(c.map((x) => [x.key, x]));
    expect(Object.keys(byKey).sort()).toEqual(["break_even", "dormant", "metric_anomaly", "no_conversions"]);
    expect(byKey.break_even.trigger).toMatchObject({ type: "cost_per_result_above", value: 5000, require_significance: true });
    expect(byKey.no_conversions.trigger.type).toBe("no_results_after_spend");
    expect(byKey.metric_anomaly.trigger).toMatchObject({ type: "metric_anomaly", ratio: 1.5 });
    expect(byKey.dormant.trigger).toMatchObject({ type: "dormant", value: 2 });
    // every condition carries both prose halves
    for (const cond of c) {
      expect(cond.watch.length).toBeGreaterThan(0);
      expect(cond.decision.length).toBeGreaterThan(0);
    }
  });

  /**
   * ⚠️ Every `watch` and `decision` reaches a user, so CLAUDE.md's ban on em
   * dashes and semicolons in UI copy covers all of them. They render on the
   * campaign strategy page and again in living_state.watching_for.
   *
   * ⚠️ `decision` must be a bare verb phrase. The page renders it as "Blot will
   * {decision}", so a decision opening with "Blot" reads as "Blot will Blot
   * leans toward extending".
   */
  it("keeps every prose half free of em dashes, semicolons, and a doubled subject", () => {
    const inputs = [
      { objective: "OUTCOME_SALES", breakEvenCpaCents: 5000, endDate: "2026-07-20", projectedCpaCents: 3000, dailyBudgetCents: 10000, durationDays: 14 },
      { objective: "OUTCOME_SALES", breakEvenCpaCents: 5000, endDate: "2026-07-20", projectedCpaCents: 9000, dailyBudgetCents: 10000, durationDays: 14 },
      { objective: "OUTCOME_LEADS", breakEvenCpaCents: 1106, endDate: "2026-07-20", projectedCpaCents: 1200, dailyBudgetCents: 5000, durationDays: 30 },
      { objective: "OUTCOME_TRAFFIC", expectedCostPerResultCents: 45, projectedWeeklyResults: 7000, endDate: "2026-07-20" },
      { objective: "OUTCOME_AWARENESS", endDate: "2026-07-20" },
    ];
    for (const input of inputs) {
      const conditions = deriveWatchConditions(input);
      expect(conditions.length).toBeGreaterThan(0);
      for (const c of conditions) {
        for (const half of [c.watch, c.decision]) {
          expect(half).not.toContain("—");
          expect(half).not.toContain(";");
        }
        expect(c.decision).not.toMatch(/^Blot\b/);
      }
    }
  });

  it("adds deadline + budget_pace conditions when the plan carries an end date + budget", () => {
    const c = deriveWatchConditions({
      objective: "OUTCOME_SALES", breakEvenCpaCents: 5000,
      endDate: "2026-07-20", projectedCpaCents: 3000, dailyBudgetCents: 10000, durationDays: 14,
    });
    const byKey = Object.fromEntries(c.map((x) => [x.key, x]));
    expect(byKey.deadline_approaching.trigger).toMatchObject({ type: "deadline_approaching", value: 1 });
    // projected CPA ($30) well under break-even ($50) → the decision leans extend
    expect(byKey.deadline_approaching.decision).toMatch(/extend/i);
    expect(byKey.budget_pace.trigger).toMatchObject({ type: "pace_over_budget", daily_budget_cents: 10000, duration_days: 14, ratio: 1.25 });
    expect(byKey.budget_underdelivery.trigger).toMatchObject({ type: "pace_under_budget", daily_budget_cents: 10000, duration_days: 14, ratio: 0.5, min_days: 4 });
  });

  it("upper-funnel: cost-per-result + fatigue + dormant; volume only when projected", () => {
    const c = deriveWatchConditions({ objective: "OUTCOME_TRAFFIC", expectedCostPerResultCents: 45, projectedWeeklyResults: 7000 });
    const byKey = Object.fromEntries(c.map((x) => [x.key, x]));
    expect(byKey.cost_per_result.trigger).toMatchObject({ type: "cost_per_result_above", value: 45, require_significance: false });
    expect(byKey.weekly_volume.trigger).toMatchObject({ type: "weekly_results_below", value: 3500 }); // 7000 × 0.5
    expect(byKey.fatigue.trigger).toMatchObject({ type: "frequency_above", value: 3 });
    expect(byKey.dormant).toBeTruthy();
    // no break-even trigger on an upper-funnel plan
    expect(c.some((x) => x.trigger?.type === "cost_per_result_above" && x.trigger?.after_learning_exit)).toBe(false);
  });

  it("buckets a LEGACY / display-label objective as conversion (dogfood-surfaced)", () => {
    // "Lead Generation" (a Meta display label) must not fall through to [] — it's a
    // conversion objective and should derive the conversion watch-fors.
    const c = deriveWatchConditions({ objective: "Lead Generation", breakEvenCpaCents: 4000 });
    expect(c.some((x) => x.key === "break_even")).toBe(true);
    const legacyEnum = deriveWatchConditions({ objective: "LEAD_GENERATION", breakEvenCpaCents: 4000 });
    expect(legacyEnum.some((x) => x.key === "break_even")).toBe(true);
  });

  it("upper-funnel with no grounded cost estimate: the cost condition is prose-only (null trigger)", () => {
    const c = deriveWatchConditions({ objective: "AWARENESS" });
    const cpr = c.find((x) => x.key === "cost_per_result");
    expect(cpr.trigger).toBeNull();
    expect(cpr.watch).toMatch(/higher than the launch estimate/i);
  });
});

describe("evaluateWatchTriggers", () => {
  const conversion = deriveWatchConditions({ objective: "OUTCOME_SALES", breakEvenCpaCents: 5000 });

  it("nothing trips on a healthy live campaign", () => {
    expect(evaluateWatchTriggers(conversion, healthySnapshot)).toEqual([]);
  });

  it("trips break-even when cost per result runs above the bar with enough volume", () => {
    const snap = { ...healthySnapshot, result_cost_cents_7d: 6250, conversions_sufficient: true };
    const tripped = evaluateWatchTriggers(conversion, snap);
    const be = tripped.find((t) => t.key === "break_even");
    expect(be).toBeTruthy();
    // ⚠️ Exact, not rounded — a rounded threshold is how an $11.06 break-even
    // prints as "$11" beside a page showing $11.06.
    expect(be.message).toContain("$62.50");
    expect(be.message).toContain("$50 bar");
    expect(be.decision).toMatch(/reassess/i);
  });

  it("does NOT trip break-even without enough conversion volume (significance gate stands in for learning)", () => {
    const snap = { ...healthySnapshot, result_cost_cents_7d: 6250, conversions_sufficient: false };
    expect(evaluateWatchTriggers(conversion, snap).some((t) => t.key === "break_even")).toBe(false);
  });

  it("trips no_conversions after enough spend with zero results", () => {
    const snap = { ...healthySnapshot, results_lifetime: 0, spend_cents_lifetime: 20000 };
    const t = evaluateWatchTriggers(conversion, snap).find((x) => x.key === "no_conversions");
    expect(t).toBeTruthy();
    expect(t.message).toContain("$200");
  });

  it("trips dormant when delivery has stopped", () => {
    const snap = { ...healthySnapshot, days_since_delivery: 3 };
    const t = evaluateWatchTriggers(conversion, snap).find((x) => x.key === "dormant");
    expect(t).toBeTruthy();
    expect(t.message).toContain("3 days");
  });

  it("trips fatigue on high frequency (upper-funnel)", () => {
    const uf = deriveWatchConditions({ objective: "OUTCOME_TRAFFIC", expectedCostPerResultCents: 45 });
    const snap = { ...healthySnapshot, frequency_recent: 3.4 };
    const t = evaluateWatchTriggers(uf, snap).find((x) => x.key === "fatigue");
    expect(t).toBeTruthy();
    expect(t.message).toContain("3.4");
  });

  it("skips prose-only conditions (null trigger) and never throws on a sparse snapshot", () => {
    const uf = deriveWatchConditions({ objective: "AWARENESS" });
    const sparse = { campaign_state: "live", is_learning: false };
    expect(() => evaluateWatchTriggers(uf, sparse)).not.toThrow();
    // cost_per_result has a null trigger here → never fires
    expect(evaluateWatchTriggers(uf, sparse).some((t) => t.key === "cost_per_result")).toBe(false);
  });

  it("returns [] defensively on bad input", () => {
    expect(evaluateWatchTriggers(null, healthySnapshot)).toEqual([]);
    expect(evaluateWatchTriggers(conversion, null)).toEqual([]);
  });
});

describe("new watch conditions — deadline, budget pacing, anomaly", () => {
  const withExtras = deriveWatchConditions({
    objective: "OUTCOME_SALES", breakEvenCpaCents: 5000,
    endDate: "2026-07-20", projectedCpaCents: 3000, dailyBudgetCents: 10000, durationDays: 14,
  });

  it("deadline trips at/under 1 day out, with a natural 'tomorrow'/'today' phrasing", () => {
    const t1 = evaluateWatchTriggers(withExtras, { ...healthySnapshot, days_until_end: 1 }).find((x) => x.key === "deadline_approaching");
    expect(t1).toBeTruthy();
    expect(t1.message).toMatch(/end tomorrow/i);
    const t0 = evaluateWatchTriggers(withExtras, { ...healthySnapshot, days_until_end: 0 }).find((x) => x.key === "deadline_approaching");
    expect(t0.message).toMatch(/end today/i);
    // not yet close
    expect(evaluateWatchTriggers(withExtras, { ...healthySnapshot, days_until_end: 5 }).some((x) => x.key === "deadline_approaching")).toBe(false);
    // no end date in the snapshot → never fires
    expect(evaluateWatchTriggers(withExtras, { ...healthySnapshot, days_until_end: null }).some((x) => x.key === "deadline_approaching")).toBe(false);
  });

  it("budget_pace trips when lifetime spend runs well ahead of the planned daily pace", () => {
    // day 5 of a $100/day plan → expected ~$500; actual $700 is 40% ahead (> 25%).
    const snap = { ...healthySnapshot, days_running: 5, spend_cents_lifetime: 70000 };
    const t = evaluateWatchTriggers(withExtras, snap).find((x) => x.key === "budget_pace");
    expect(t).toBeTruthy();
    expect(t.message).toMatch(/ahead of the planned pace/i);
    // on-pace ($500) does not trip
    expect(evaluateWatchTriggers(withExtras, { ...healthySnapshot, days_running: 5, spend_cents_lifetime: 50000 }).some((x) => x.key === "budget_pace")).toBe(false);
    // guarded off before day 3
    expect(evaluateWatchTriggers(withExtras, { ...healthySnapshot, days_running: 2, spend_cents_lifetime: 90000 }).some((x) => x.key === "budget_pace")).toBe(false);
  });

  it("budget_underdelivery trips when a delivering campaign spends well under the planned pace", () => {
    // day 8 of a $100/day plan. Ramp grace excludes 3 days → effectiveDays 5, expected $500;
    // actual $150 is under 50% of that pace.
    const snap = { ...healthySnapshot, days_running: 8, spend_cents_lifetime: 15000, spend_cents_7d: 10000, days_since_delivery: 0 };
    const t = evaluateWatchTriggers(withExtras, snap).find((x) => x.key === "budget_underdelivery");
    expect(t).toBeTruthy();
    expect(t.message).toMatch(/under the planned pace/i);
    // on-pace (~$500) does not trip
    expect(evaluateWatchTriggers(withExtras, { ...snap, spend_cents_lifetime: 50000 }).some((x) => x.key === "budget_underdelivery")).toBe(false);
    // a fully stopped campaign (no recent spend) is dormant's job, not this
    expect(evaluateWatchTriggers(withExtras, { ...snap, spend_cents_7d: 0 }).some((x) => x.key === "budget_underdelivery")).toBe(false);
    // paused a couple days ago (trailing 7d spend not yet zero) → not flagged as under-delivery
    expect(evaluateWatchTriggers(withExtras, { ...snap, days_since_delivery: 3 }).some((x) => x.key === "budget_underdelivery")).toBe(false);
    // guarded off during the learning ramp
    expect(evaluateWatchTriggers(withExtras, { ...healthySnapshot, days_running: 2, spend_cents_lifetime: 1000, spend_cents_7d: 800 }).some((x) => x.key === "budget_underdelivery")).toBe(false);
  });

  it("metric_anomaly trips when cost per result spikes past 1.5x its baseline (with volume)", () => {
    const snap = { ...healthySnapshot, result_cost_cents_recent: 3000, result_cost_cents_baseline: 1500, results_baseline: 12 };
    const t = evaluateWatchTriggers(withExtras, snap).find((x) => x.key === "metric_anomaly");
    expect(t).toBeTruthy();
    expect(t.message).toMatch(/up 100% from a \$15 baseline/i);
    // a thin baseline (< 5 results) is not trustworthy → no trip
    expect(evaluateWatchTriggers(withExtras, { ...snap, results_baseline: 3 }).some((x) => x.key === "metric_anomaly")).toBe(false);
    // within 1.5x → no trip
    expect(evaluateWatchTriggers(withExtras, { ...snap, result_cost_cents_recent: 2000 }).some((x) => x.key === "metric_anomaly")).toBe(false);
  });
});

describe("partitionConditions + daysUntilEnd", () => {
  it("splits deadline (plan-basis) from the metric-basis triggers", async () => {
    const { partitionConditions } = await import("../watchConditions");
    const c = deriveWatchConditions({ objective: "OUTCOME_SALES", breakEvenCpaCents: 5000, endDate: "2026-07-20" });
    const { plan, metric } = partitionConditions(c);
    expect(plan.map((x) => x.key)).toEqual(["deadline_approaching"]);
    expect(metric.some((x) => x.key === "deadline_approaching")).toBe(false);
    expect(metric.some((x) => x.key === "dormant")).toBe(true);
  });

  it("daysUntilEnd counts whole UTC days (0 = ends today, negative = past)", async () => {
    const { daysUntilEnd } = await import("../watchConditions");
    const now = new Date("2026-07-19T12:00:00Z");
    expect(daysUntilEnd("2026-07-20", now)).toBe(1);
    expect(daysUntilEnd("2026-07-19", now)).toBe(0);
    expect(daysUntilEnd("2026-07-17", now)).toBe(-2);
    expect(daysUntilEnd(null, now)).toBeNull();
  });
});

/**
 * ⚠️ THE ALARM IS THE EXPECTED COST, NEVER THE GOAL. The goal is set better than the market on
 * purpose, so a campaign between the two is on plan; alarming at the goal fires on healthy ones.
 */
describe("the cost alarm on a plan with two numbers", () => {
  const costRow = (args) => deriveWatchConditions({ objective: "LEADS", ...args }).find((c) => c.key === "break_even");

  it("fires above the expected cost when nothing prices a lead", () => {
    const row = costRow({ goalCostPerResultCents: 5000, expectedCostPerResultCents: 7000 });
    expect(row.trigger.value).toBe(7000);
    expect(row.watch).toContain("$70 expected cost");
  });

  it("fires above break-even when the owner's numbers price a lead", () => {
    const row = costRow({ breakEvenCpaCents: 2212, goalCostPerResultCents: 5000, expectedCostPerResultCents: 7000 });
    expect(row.trigger.value).toBe(2212);
  });

  it("keeps the goal on a plan from before the two numbers existed", () => {
    expect(costRow({ goalCostPerResultCents: 5000 }).trigger.value).toBe(5000);
  });
});
