import { describe, it, expect } from "vitest";
import { renderWatchPlanBlock, WATCH_PLAN_MARKER } from "../renderWatchPlanBlock";

const ctx = (watch_plan) => ({ strategy: { watch_plan } });
const block = (text) => JSON.parse(text.match(/```blot-when\n(.*)\n```/)[1]);

describe("renderWatchPlanBlock", () => {
  /** The owner agrees to the plan the daily read follows, so it renders from the record, never a retelling. */
  it("runs each stretch as what's checked, then what would make Blot act", () => {
    const out = renderWatchPlanBlock(ctx([
      {
        stretch: "First 2 days",
        watch: "whether the ads are live and the budget is spending",
        triggers: [
          { kind: "setup", condition: "An ad is rejected or never publishes", action: "I'll fix it and ask you to approve the resubmit" },
          { kind: "delivery", condition: "If CPM doubles with spend under half the budget.", action: "I'll ask you to approve a wider audience." },
        ],
      },
    ]));
    const { title, stretches } = block(out);
    expect(title).toBe("How I'll run it once it's live");
    expect(stretches).toEqual([{
      title: "First 2 days",
      lines: [
        "Whether the ads are live and the budget is spending.",
        "If an ad is rejected or never publishes, I'll fix it and ask you to approve the resubmit.",
        "If CPM doubles with spend under half the budget, I'll ask you to approve a wider audience.",
      ],
    }]);
  });

  /** Live 2026-09-17: the owner read "if meta spends under $35" in their own plan. */
  it("keeps a name's capital when the clause runs mid-sentence", () => {
    const { stretches } = block(renderWatchPlanBlock(ctx([
      { stretch: "Every day", watch: "Spend", triggers: [
        { kind: "delivery", condition: "Meta spends under $35 of the $50", action: "I'll ask you to approve widening delivery" },
        { kind: "data", condition: "CPM doubles", action: "I'll check the audience with you" },
        { kind: "data", condition: "An ad is rejected", action: "I'll bring you the fix" },
      ] }])));
    expect(stretches[0].lines.slice(1)).toEqual([
      "If Meta spends under $35 of the $50, I'll ask you to approve widening delivery.",
      "If CPM doubles, I'll check the audience with you.",
      "If an ad is rejected, I'll bring you the fix.",
    ]);
  });

  it("renders nothing without a plan on record", () => {
    expect(renderWatchPlanBlock(ctx([]))).toBe("");
    expect(renderWatchPlanBlock(null)).toBe("");
    expect(WATCH_PLAN_MARKER).toBe("{{watch_plan}}");
  });
});
