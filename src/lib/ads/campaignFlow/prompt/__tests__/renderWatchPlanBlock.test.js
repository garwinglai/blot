import { describe, it, expect } from "vitest";
import { renderWatchPlanBlock, WATCH_PLAN_MARKER } from "../renderWatchPlanBlock";

const ctx = (watch_plan) => ({ strategy: { watch_plan } });
const timeline = (text) => JSON.parse(text.match(/```blot-timeline\n(.*)\n```/)[1]);

describe("renderWatchPlanBlock", () => {
  /** The owner agrees to the plan the daily read follows, so it renders from the record, never a retelling. */
  it("renders each stretch with what's checked and what would make Blot act", () => {
    const out = renderWatchPlanBlock(ctx([
      {
        stretch: "Every day",
        watch: "whether the ads are live and the budget is spending",
        triggers: [
          { kind: "setup", condition: "An ad is rejected or never publishes", action: "I'll fix it and bring it back to you" },
          { kind: "delivery", condition: "CPM doubles with spend under half the budget.", action: "I'll ask you to approve a wider audience." },
        ],
      },
    ]));
    expect(out.startsWith("## How I'll run it after launch")).toBe(true);
    expect(timeline(out).stretches).toEqual([{
      title: "Every day",
      check: "Whether the ads are live and the budget is spending.",
      triggers: [
        { kind: "setup", label: "Setup problem", when: "If an ad is rejected or never publishes", then: "I'll fix it and bring it back to you." },
        { kind: "delivery", label: "Spending problem", when: "If CPM doubles with spend under half the budget", then: "I'll ask you to approve a wider audience." },
      ],
    }]);
  });

  it("renders nothing without a plan on record", () => {
    expect(renderWatchPlanBlock(ctx([]))).toBe("");
    expect(renderWatchPlanBlock(null)).toBe("");
    expect(WATCH_PLAN_MARKER).toBe("{{watch_plan}}");
  });
});
