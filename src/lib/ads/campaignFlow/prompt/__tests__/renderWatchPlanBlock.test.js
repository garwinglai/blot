import { describe, it, expect } from "vitest";
import { renderWatchPlanBlock, WATCH_PLAN_MARKER } from "../renderWatchPlanBlock";

const record = (watch_plan) => ({ current: 1, versions: [{ n: 1, strategy: { watch_plan } }] });

describe("renderWatchPlanBlock", () => {
  /** The owner agrees to the plan the daily read follows, so it renders from the record, never a retelling. */
  it("renders each stretch with what's watched and what would make Blot act", () => {
    const out = renderWatchPlanBlock(record([
      {
        stretch: "Every day",
        watch: "Whether the ads are live and the budget is spending.",
        triggers: [
          { kind: "setup", condition: "An ad is rejected or never publishes", action: "fix it and bring it back to you" },
          { kind: "delivery", condition: "CPM doubles with spend under half the budget", action: "check the audience and budget with you." },
        ],
      },
      { stretch: "Once each angle has data", watch: "Which angle brings signups cheaper.", triggers: [{ kind: "data", condition: "Each angle has about 25 signups", action: "bring you the winner to scale" }] },
    ]));
    expect(out).toBe([
      "**Every day**",
      "Whether the ads are live and the budget is spending.",
      "- Setup: if an ad is rejected or never publishes, fix it and bring it back to you.",
      "- Spending: if CPM doubles with spend under half the budget, check the audience and budget with you.",
      "",
      "**Once each angle has data**",
      "Which angle brings signups cheaper.",
      "- Data: if each angle has about 25 signups, bring you the winner to scale.",
    ].join("\n"));
  });

  it("renders nothing without a plan on record", () => {
    expect(renderWatchPlanBlock(record([]))).toBe("");
    expect(renderWatchPlanBlock(null)).toBe("");
    expect(WATCH_PLAN_MARKER).toBe("{{watch_plan}}");
  });
});
