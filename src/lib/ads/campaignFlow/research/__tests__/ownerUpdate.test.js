import { describe, it, expect } from "vitest";
import { ownerToldUsSomething, ownerClaimsAFix, factsThatMoved } from "../ownerUpdate";

/**
 * ⚠️ EVERY CASE HERE IS A SENTENCE AN OWNER WOULD ACTUALLY SEND, and most were probed against a
 * REAL live plan (campaign_plans 314c9928) whose own still-open list was asking exactly two
 * things: how long a subscriber stays, and what share of free trials become paying customers.
 *
 * The asymmetry sets the tuning. A false positive costs ONE fast extract that verifies nothing. A
 * false negative silently drops the number the whole plan is priced against, on the turn the owner
 * believes they have just answered the question Blot asked them. So this list leans permissive,
 * and the expensive half is gated separately by `factsThatMoved`.
 */
describe("hearing that the owner told us something", () => {
  // The answers to the two questions that live plan was asking, in the words owners use.
  it.each([
    "about 20% of trials convert",
    "my subscribers stay about 8 months",
    "roughly a fifth become paying customers",
    "one in five sign up and stick around",
    "it's more like 25% of signups",
    "we close about a third of them",
    "a customer is worth maybe 600 over their life",
    "LTV is about $400",
    "margin's actually 60 not 75",
    "my leads cost me $80 on my own ads",
  ])("hears a stated fact: %s", (said) => {
    expect(ownerToldUsSomething(said)).toBe(true);
  });

  /**
   * ⚠️ THE NOUNS MATTER AS MUCH AS THE VERBS. The first version of the word list had convert,
   * close and value but none of paying, customers, signups or trials — so the two sentences a real
   * plan was waiting on ("roughly a fifth become paying customers", "one in five sign up and stick
   * around") were both dropped on the floor.
   */
  it("hears a rate stated with the noun and no verb", () => {
    expect(ownerToldUsSomething("roughly a fifth become paying customers")).toBe(true);
    expect(ownerToldUsSomething("one in five sign up and stick around")).toBe(true);
  });

  it.each([
    "I fixed the pricing page",
    "added the price under the button",
    "pixel's installed now",
    "page is faster now, 2.1s",
    "sorted the load time",
    "done",
  ])("hears a fix they claim: %s", (said) => {
    expect(ownerToldUsSomething(said)).toBe(true);
    expect(ownerClaimsAFix(said)).toBe(true);
  });

  /**
   * ⚠️ A DIGIT IS NOT A FACT. Every one of these is an ordinary review turn, and firing the intake
   * read on them would spend a model call per message to verify nothing.
   */
  it.each([
    "why did you pick 3 ad sets?",
    "rewrite ad 2's hook",
    "what's a hook?",
    "can you make the copy shorter",
    "which angle do you think is stronger",
    "show me the ads again",
    "when should I launch this",
    "make ad 1 punchier",
    "I don't like the second headline",
  ])("stays quiet on: %s", (said) => {
    expect(ownerToldUsSomething(said)).toBe(false);
    expect(ownerClaimsAFix(said)).toBe(false);
  });

  it("reads through the markdown a tab leaves behind, and ignores empty input", () => {
    expect(ownerToldUsSomething("[Continue without these](/action/say?text=Continue)")).toBe(false);
    expect(ownerToldUsSomething("")).toBe(false);
    expect(ownerToldUsSomething(null)).toBe(false);
    expect(ownerClaimsAFix(undefined)).toBe(false);
  });
});

describe("what moved", () => {
  it("reports the three facts that live nowhere but the intake", () => {
    const moved = factsThatMoved(
      { close_rate_pct: 10, lead_value_cents: null, stated_cost_per_result_cents: null },
      { close_rate_pct: 33, lead_value_cents: 4000, stated_cost_per_result_cents: 8000 },
    );
    expect(moved.map((m) => m.field).sort()).toEqual(["close_rate_pct", "lead_value_cents", "stated_cost_per_result_cents"]);
    expect(moved.find((m) => m.field === "close_rate_pct")).toMatchObject({ from: 10, to: 33 });
  });

  /**
   * ⚠️ A PLAN SETTING IS NOT A FACT THIS STEP OWNS. While the budget was reported here, "change the
   * budget to $80/day" bought a paid research re-read and wrote an intake budget the plan did not
   * agree with. Budget, window and objective move through propose_plan_edit under the owner's
   * approval, and repriceCommitment already re-derives what they mean for volume on every read.
   */
  it("ignores the plan's own settings, so a settings request buys no research read", () => {
    expect(factsThatMoved({ daily_budget_cents: 5000 }, { daily_budget_cents: 8000 })).toEqual([]);
    expect(factsThatMoved({ objective: "LEADS" }, { objective: "SALES" })).toEqual([]);
  });

  // A value nobody has ever stated is not a change TO nothing, in either direction.
  it("treats an unknown value as no movement", () => {
    expect(factsThatMoved({ close_rate_pct: 25 }, { close_rate_pct: null })).toEqual([]);
    expect(factsThatMoved({}, {})).toEqual([]);
    expect(factsThatMoved(null, null)).toEqual([]);
    expect(factsThatMoved({ close_rate_pct: null }, { close_rate_pct: 25 })).toMatchObject([{ from: null, to: 25 }]);
  });
});
