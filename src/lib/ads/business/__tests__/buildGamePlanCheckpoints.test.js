import { describe, it, expect } from "vitest";
import { buildGamePlan } from "../buildGamePlan";

const days = (n) => buildGamePlan({ durationDays: n, optimizationEvent: "LEAD", audienceStrategy: "cold" })
  .checkpoints.map((c) => `${c.type}@${c.day}`);

describe("game plan checkpoints", () => {
  /**
   * ⚠️ THE WRAP-UP MUST CLOSE THE RUN, NOT PRECEDE ITS DECISION. `wrapDay` is
   * `durationDays - 1` and the old guard only skipped an exact collision, so a 14-day
   * campaign — a standard length — put "Final performance review" on day 13 and "Kill
   * underperformers, scale winners" on day 14. Live on plan 0121f5c0.
   */
  it("never puts the wrap-up before the decision it closes", () => {
    for (const n of [10, 12, 14, 15, 20, 21, 25, 30, 45, 60]) {
      const list = buildGamePlan({ durationDays: n, optimizationEvent: "LEAD", audienceStrategy: "cold" }).checkpoints;
      const wrap = list.find((c) => c.type === "wrap_up");
      if (!wrap) continue;
      const latestOther = Math.max(...list.filter((c) => c.type !== "wrap_up").map((c) => c.day));
      expect(wrap.day, `${n} days`).toBeGreaterThan(latestOther);
    }
  });

  it("drops the wrap-up when the decision already closes the run", () => {
    // 14 days: the strategy decision lands on the final day and is the wrap-up.
    expect(days(14)).toEqual(["launch_health@1", "early_signal@3", "learning_review@7", "strategy_decision@14"]);
  });

  it("still closes a long run with one", () => {
    expect(days(30)).toContain("wrap_up@29");
  });
});
