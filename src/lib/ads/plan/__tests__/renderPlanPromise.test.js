import { describe, it, expect } from "vitest";
import { renderPlanPromise } from "../renderPlanPromise";
import { buildCommitment, withCommitment, currentSettings } from "../planCommitment";
import { withSettledItem } from "../planOpenItems";

const strategy = {
  goal_cost_per_result_cents: 4100,
  goal_cost_basis: "account_delivery",
  goal_cost_why: "Their own leads have cost $41 across 1,400 clicks.",
  duration_days: 30,
  objective: "LEADS",
  daily_budget_cents: 5000,
  test_plan: { question: "Which reason to buy pulls harder?", compares: "angles" },
  fix_before_launch: [{ problem: "The landing page loads in 6.4s on mobile.", fix: "Compress the hero image." }],
  still_open: [{ missing: "What share of leads become customers", changes: "What a lead can cost and still pay." }],
};
const math = { break_even_per_result_cents: 5800, results_over_window: 36, results_per_side: 18, min_results_per_ad: 25, sides_compared: 2, ad_count: 4, angle_count: 2 };
const planData = {
  objective: "OUTCOME_LEADS", daily_budget_cents: 5000, schedule: { duration_days: 30 },
};
const built = () => withCommitment(planData, buildCommitment({
  strategy, math, nowIso: "2026-09-23T00:00:00Z", versionN: 1,
  builtSettings: currentSettings(planData, { adCount: 4, angleCount: 2 }),
}));

describe("renderPlanPromise", () => {
  it("renders the components the owner's new information can move", () => {
    const out = renderPlanPromise(built());
    expect(out).toContain("$41 per lead");
    expect(out).toContain("account delivery");
    expect(out).toContain("BREAK-EVEN AT BUILD (a side check, never the goal): $58 per lead");
    expect(out).toContain("Which reason to buy pulls harder?");
    expect(out).toContain("30 days");
    expect(out).toContain("The landing page loads in 6.4s on mobile.");
    expect(out).toContain("What share of leads become customers");
  });

  /**
   * ⚠️ THE SPLIT IS THE WHOLE POINT. A margin moves whether the campaign can pay for itself; a
   * budget moves only how much data the window buys. A block that blurred them would have Blot
   * either crying wolf on a budget change or saying nothing about a broken break-even.
   */
  it("says which change moves the goal's case and which only moves volume", () => {
    const out = renderPlanPromise(built());
    expect(out).toMatch(/BREAK-EVEN AT BUILD[\s\S]*SUPERSEDES THIS FIGURE/);
    expect(out).toMatch(/THE WINDOW[\s\S]*does not fall because someone spent less/);
  });

  /**
   * ⚠️ REAL DATA: 14 of 15 plans in the database carry `angle_count: 0`, because
   * getAdAndAngleCounts cannot derive it from most built plan shapes. The first version read
   * `angle_count || 1` and printed "3 ads across 1 angles" — bad grammar, and a false claim of a
   * one-angle test on a plan whose own test compares two.
   */
  it("says only what it knows when the angle count is missing", () => {
    const zero = built();
    zero.commitment = { ...zero.commitment, settings: { ...zero.commitment.settings, ad_count: 3, angle_count: 0 } };
    const out = renderPlanPromise(zero);
    expect(out).toContain("3 ads");
    expect(out).not.toContain("1 angles");
    expect(out).not.toContain("1 angle");
  });

  it("pluralises the angle count correctly when it is known", () => {
    const one = built();
    one.commitment = { ...one.commitment, settings: { ...one.commitment.settings, ad_count: 2, angle_count: 1 } };
    expect(renderPlanPromise(one)).toContain("2 ads across 1 angle ");
    const two = built();
    two.commitment = { ...two.commitment, settings: { ...two.commitment.settings, ad_count: 4, angle_count: 2 } };
    expect(renderPlanPromise(two)).toContain("4 ads across 2 angles");
  });

  /**
   * ⚠️ LIVE LEAK, plan 314c9928 on 2026-09-25. The owner answered one of the two open questions
   * and Blot replied "the one number still outstanding, [open:0], now has real teeth" — correct
   * reasoning, correct reference, and an internal array index handed to the owner mid-sentence.
   */
  it("says the ids are handles for the tool and never for the owner", () => {
    const out = renderPlanPromise(built());
    expect(out).toMatch(/HANDLES FOR edit_plan with action settle AND NOTHING ELSE/);
    expect(out).toMatch(/Never write one in a message to the owner/);
  });

  /**
   * ⚠️ LIVE 2026-09-25 AND IT COST THE WHOLE FEATURE. The block said the promise was "written when
   * the draft was built and never edited since". The owner gave a measured $95 against a $70
   * benchmark; Blot said "I shouldn't keep the goal where it is once better evidence exists"; the
   * owner said reset it — and Blot refused with "it's locked in as what this campaign launched
   * with", on a draft that had never launched. A block describing a record as immutable reads as
   * forbidding the tool that changes it.
   */
  it("moves the goal only on the owner's word, and never reads as forbidding edit_plan with action goal", () => {
    const out = renderPlanPromise(built());
    expect(out).not.toContain("never edited since");
    expect(out).toMatch(/moves only on the owner's approval/);
    expect(out).toMatch(/Never tell them the goal is locked in/);
  });

  it("shows the expected cost beside the goal when the plan carries both", () => {
    const pd = built();
    pd.commitment = { ...pd.commitment, expected_cost_per_result_cents: 7000, expected_basis: "category_estimate", goal_results_over_window: 30, expected_results_over_window: 21 };
    const out = renderPlanPromise(pd);
    expect(out).toContain("EXPECTED: $70 per lead, from category estimate");
    expect(out).toContain("about 21 leads expected over it, about 30 at the goal");
  });

  it("prints the ad account's own currency, never dollars by default", () => {
    expect(renderPlanPromise(built(), { currency: "EUR" })).toContain("€41");
  });

  it("says break-even is uncomputed rather than inventing one", () => {
    const thin = withCommitment(planData, buildCommitment({
      strategy: { ...strategy, test_plan: {} }, math: {}, nowIso: "2026-09-23T00:00:00Z", versionN: 1,
    }));
    const out = renderPlanPromise(thin);
    expect(out).toContain("not computed");
    expect(out).not.toMatch(/BREAK-EVEN: \$0/);
  });

  /**
   * ⚠️ THE ID IS WHAT edit_plan with action settle TAKES, so it has to be on screen beside the item. Without it
   * a model would have to repeat the problem sentence back verbatim to close one.
   */
  it("prints each item with the id that closes it", () => {
    expect(renderPlanPromise(built())).toContain("- [fix:0] The landing page loads in 6.4s on mobile.");
    expect(renderPlanPromise(built())).toContain("- [open:0] What share of leads become customers");
  });

  it("shows a settled item as handled rather than dropping it, and says not to raise it again", () => {
    const fixed = withSettledItem(built(), { id: "fix:0", how: "Re-read their page: 1.9s on mobile now.", at: "2026-09-23T00:00:00Z" });
    const out = renderPlanPromise(fixed);
    expect(out).toContain("TO FIX BEFORE LAUNCH: nothing outstanding.");
    expect(out).toMatch(/HANDLED SINCE[\s\S]*do not raise these again/);
    expect(out).toContain("Re-read their page: 1.9s on mobile now.");
    // Still outstanding, so the still-open heading keeps asking.
    expect(out).toContain("- [open:0] What share of leads become customers");
  });

  // Every plan built before commitments existed has none, and a review turn on one must simply
  // carry no promise block rather than an empty heading that reads as "it promised nothing".
  it("renders nothing at all when the plan has no commitment", () => {
    expect(renderPlanPromise({ objective: "OUTCOME_SALES" })).toBe("");
    expect(renderPlanPromise(null)).toBe("");
  });
});
