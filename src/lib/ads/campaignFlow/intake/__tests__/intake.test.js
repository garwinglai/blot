import { describe, it, expect, vi } from "vitest";
import { verifyIntake, ownerSaidAmount, intakeComplete } from "../verifyIntake";
import { extractIntake, intakeSchema, MAX_NULLABLE_FIELDS } from "../extractIntake";

const t = (...owner) => owner.flatMap((c) => [{ role: "assistant", content: "What can you spend a day, and what do you want more of?" }, { role: "user", content: c }]);

describe("ownerSaidAmount", () => {
  it("matches the number however it was written", () => {
    expect(ownerSaidAmount("about $1,500 a month", 1500)).toBe(true);
    expect(ownerSaidAmount("1.5k/mo", 1500)).toBe(true);
    expect(ownerSaidAmount("$300/day", 300)).toBe(true);
    expect(ownerSaidAmount("$1500", 150)).toBe(false);
  });
});

describe("verifyIntake", () => {
  it("keeps a budget the owner said and converts it to daily cents", () => {
    const v = verifyIntake({ budget_amount: 3000, budget_period: "month", goal: "trial signups", goal_quote: "more trial signups" }, t("3000 a month, want more trial signups"));
    expect(v.daily_budget_cents).toBe(9868);
    expect(v.goal).toBe("trial signups");
    expect(intakeComplete(v)).toBe(true);
  });

  it("drops a number the owner never typed", () => {
    const v = verifyIntake({ budget_amount: 500, budget_period: "day", goal: "sales", goal_quote: "sales" }, t("let's grow sales"));
    expect(v.daily_budget_cents).toBeNull();
    expect(intakeComplete(v)).toBe(false);
  });

  it("accepts handing both decisions to Blot", () => {
    const v = verifyIntake({ budget_deferred_quote: "you pick", goal_deferred_quote: "your call" }, t("you pick the budget, goal is your call too"));
    expect(v).toMatchObject({ budget_deferred: true, goal_deferred: true });
    expect(intakeComplete(v)).toBe(true);
  });

  it("recognises going ahead without the missing information only in their words", () => {
    expect(verifyIntake({ continue_without_quote: "skip that" }, t("skip that, keep going")).continue_without).toBe(true);
    // Dogfood 2026-09-29: not knowing the number is going ahead without it, as the read reports it.
    expect(verifyIntake({ continue_without_quote: "not sure yet - first campaign." }, t("not sure yet - first campaign.")).continue_without).toBe(true);
    expect(verifyIntake({ continue_without_quote: "go ahead without it" }, t("ok")).continue_without).toBe(false);
    expect(verifyIntake({ continue_without_quote: "skip that" }, t("skip that, keep going", "done, margin is saved")).continue_without).toBe(false);
  });
});

describe("the owner's own numbers", () => {
  it("keeps a close rate, a lead's worth and a real cost only as the owner wrote them", () => {
    const v = verifyIntake({ close_rate_pct: 25, lead_value_amount: 400, cost_per_result_amount: 38 }, t("about 1 in 4 leads close, a lead is worth $400 to us, and they cost $38 now"));
    expect(v).toMatchObject({ close_rate_pct: 25, lead_value_cents: 40000, stated_cost_per_result_cents: 3800 });
    expect(verifyIntake({ close_rate_pct: 30 }, t("most of them close")).close_rate_pct).toBeNull();
  });

  /** Live 2026-09-15 (7d5df207): the owner answered "1" twice and was asked a third time. */
  it("reads a bare number answering 'out of every 10' as that many in 10, whatever the extraction said", () => {
    const asked = (answer) => [
      { role: "assistant", content: "Out of every 10 people who sign up for the free trial, how many become paying subscribers?" },
      { role: "user", content: answer },
    ];
    expect(verifyIntake({ close_rate_pct: 1 }, asked("1")).close_rate_pct).toBe(10);
    expect(verifyIntake(null, asked("about 2")).close_rate_pct).toBe(20);
    expect(verifyIntake(null, asked("1, and most stay a year")).close_rate_pct).toBe(10);
    expect(verifyIntake(null, asked("1. most stay a year")).close_rate_pct).toBe(10);
    expect(verifyIntake(null, asked("1.5 years")).close_rate_pct).toBeNull();
    expect(verifyIntake(null, asked("8 months")).close_rate_pct).toBeNull();
    expect(verifyIntake({ close_rate_pct: 30 }, asked("not sure how long they stay, 3 of 10 convert")).close_rate_pct).toBe(30);
    expect(verifyIntake(null, [{ role: "assistant", content: "What's your budget?" }, { role: "user", content: "1" }]).close_rate_pct).toBeNull();
  });
});

/**
 * Nobody is asked where leads go any more — settleLeadDestination derives it from whether
 * the product has a website link. This still reads their words, because a derivation must
 * never overrule something the owner actually said, and nothing else hears it.
 */
describe("where leads go", () => {
  it("takes a typed choice only when it names one place", () => {
    expect(verifyIntake({ lead_destination: "website" }, t("send them to my site please")).lead_destination).toBe("WEBSITE");
    expect(verifyIntake({ lead_destination: "website" }, t("send them to blot.dev")).lead_destination).toBe("WEBSITE");
    expect(verifyIntake({ lead_destination: "instant_form" }, t("just use a lead form")).lead_destination).toBe("INSTANT_FORM");
    expect(verifyIntake({ lead_destination: "instant_form" }, t("a form on my website")).lead_destination).toBeNull();
    expect(verifyIntake({ lead_destination: "website" }, t("$50/day for signups")).lead_destination).toBeNull();
  });
});

describe("how long a subscriber stays", () => {
  it("keeps months and a lifetime value only as the owner said them", () => {
    const months = (n, said) => verifyIntake({ subscriber_months: n }, t(said)).subscriber_months;
    expect(months(8, "about 8 months")).toBe(8);
    expect(months(12, "most stay about a year")).toBe(12);
    expect(months(18, "a year and a half")).toBe(18);
    expect(months(24, "2 years or so")).toBe(24);
    expect(months(12, "they stay a while")).toBeNull();
    expect(months(400, "400")).toBeNull();
    expect(verifyIntake({ lifetime_value_amount: 600 }, t("a subscriber is worth about $600 to us")).lifetime_value_cents).toBe(60000);
  });
});

describe("extractIntake", () => {
  it("verifies what the model returns and survives a failed call", async () => {
    const generate = vi.fn(async () => ({ object: { budget_amount: 200, budget_period: "day", goal: "leads", goal_quote: "more leads" } }));
    expect((await extractIntake({ transcript: t("$200/day, more leads"), generate })).daily_budget_cents).toBe(20000);
    const failing = vi.fn(async () => { throw new Error("down"); });
    expect(intakeComplete(await extractIntake({ transcript: t("$200/day"), generate: failing }))).toBe(false);
  });

  it("stays under the provider's nullable-field limit, past which every read fails", () => {
    const nullable = Object.values(intakeSchema.shape).filter((f) => f.isNullable());
    expect(nullable.length).toBeLessThanOrEqual(MAX_NULLABLE_FIELDS);
  });
});

/**
 * ⚠️ THE LOOP OF 2026-09-21 (conversation 6b149985). The owner typed "signsup", the read
 * came back "signups", a verbatim check threw the goal away, `intakeComplete` stayed false
 * and the step asked the same question on every turn. Nothing was recorded, no error was
 * raised anywhere, and Blot — with no research block to reason from, because research
 * never ran — filled three turns with a cost per lead, a break-even and a projection it
 * had invented.
 *
 * A model reading free text NORMALISES it. Rejecting every normalisation as an invention
 * makes the common case the failing case.
 */
describe("a phrase the model tidied is still the owner's", () => {
  const dogfood = [
    { role: "user", content: "Create a campaign for @Blot i have $50/day" },
    { role: "assistant", content: "What do you want more of: free trial signups, paid subscribers, or leads?" },
    { role: "user", content: "signsup" },
  ];

  it("takes the goal through a typo, and completes the intake", () => {
    const v = verifyIntake({ budget_amount: 50, budget_period: "day", goal: "signups", goal_quote: "signups" }, dogfood);
    expect(v.daily_budget_cents).toBe(5000);
    expect(v.goal).toBe("signups");
    expect(intakeComplete(v)).toBe(true);
  });

  it("takes a plural, a capital and a longer quote anchored on one real word", () => {
    const said = t("i want more Signups from this");
    expect(verifyIntake({ goal: "signups", goal_quote: "signup" }, said).goal).toBe("signups");
    expect(verifyIntake({ goal: "trial signups", goal_quote: "more trial signups" }, said).goal).toBe("trial signups");
  });

  /**
   * The gate still has to do its job: a goal the owner never expressed shares no real word
   * with anything they typed, and is dropped exactly as before.
   */
  it("still drops a goal they never said", () => {
    const v = verifyIntake({ budget_amount: 50, budget_period: "day", goal: "phone calls", goal_quote: "phone calls" }, dogfood);
    expect(v.goal).toBeNull();
    expect(intakeComplete(v)).toBe(false);
  });

  // Filler carries no anchor: "more of them" matching anything would let the gate pass on
  // a sentence that says nothing.
  it("does not let filler words anchor an invented quote", () => {
    expect(verifyIntake({ goal: "sales", goal_quote: "more of them" }, t("i want more signups")).goal).toBeNull();
  });

  // Below four letters a near miss is a different word, not a typo.
  it("does not treat a short lookalike as the same word", () => {
    expect(verifyIntake({ goal: "add-ons", goal_quote: "add" }, t("i want more ads")).goal).toBeNull();
  });
});

/**
 * ⚠️ THE STRICT HALF STAYS STRICT. A field that DESCRIBES can be read loosely, because the
 * worst case is a goal worded differently and visible on the plan. A field that ACTS
 * cannot: waving a question through that nobody waved through skips something real.
 */
describe("a wave-through is verbatim or it is nothing", () => {
  it("takes the owner's own words going ahead", () => {
    const v = verifyIntake({ continue_without_quote: "skip it" }, t("skip it"));
    expect(v.continue_without).toBe(true);
  });

  it("refuses one that only nearly matches", () => {
    const v = verifyIntake({ continue_without_quote: "continue" }, t("i am continuing to think about it"));
    expect(v.continue_without).toBe(false);
  });
});
