import { describe, it, expect, vi } from "vitest";
import { verifyIntake, ownerSaidAmount, intakeComplete } from "../verifyIntake";
import { extractIntake } from "../extractIntake";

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
    expect(verifyIntake(null, [{ role: "assistant", content: "What's your budget?" }, { role: "user", content: "1" }]).close_rate_pct).toBeNull();
  });
});

describe("extractIntake", () => {
  it("verifies what the model returns and survives a failed call", async () => {
    const generate = vi.fn(async () => ({ object: { budget_amount: 200, budget_period: "day", goal: "leads", goal_quote: "more leads" } }));
    expect((await extractIntake({ transcript: t("$200/day, more leads"), generate })).daily_budget_cents).toBe(20000);
    const failing = vi.fn(async () => { throw new Error("down"); });
    expect(intakeComplete(await extractIntake({ transcript: t("$200/day"), generate: failing }))).toBe(false);
  });
});
