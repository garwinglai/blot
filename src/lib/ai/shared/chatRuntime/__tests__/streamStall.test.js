import { describe, it, expect } from "vitest";
import { untilStalled, createStallWatch } from "../streamStall";
import { applyCutOffNote, CUT_OFF_NOTE } from "../streamFailure";

const LIMITS = { insideText: 20, betweenBlocks: 60, toolRunning: 120 };

/** Yields `parts` a tick apart, then waits `silenceMs` (forever when null) before ending. */
function stream(parts, silenceMs = null) {
  return {
    async *[Symbol.asyncIterator]() {
      for (const p of parts) { await new Promise((r) => setTimeout(r, 1)); yield p; }
      await new Promise((r) => { if (silenceMs != null) setTimeout(r, silenceMs); });
    },
  };
}

async function drain(source) {
  const seen = [];
  let stalled = null;
  for await (const p of untilStalled(source, (s) => { stalled = s; }, LIMITS)) seen.push(p.type);
  return { seen, stalled };
}

/** Live 2026-09-14 (ca29e25f): the strategy stopped mid-word and the turn waited twenty minutes. */
describe("untilStalled", () => {
  it("ends the turn when text stops mid-word, keeping what already arrived", async () => {
    const { seen, stalled } = await drain(stream([{ type: "text-start" }, { type: "text-delta", text: "you appro" }]));
    expect(seen).toEqual(["text-start", "text-delta"]);
    expect(stalled).toMatchObject({ lastPart: "text-delta", insideText: true, toolsRunning: 0 });
  });

  it("gives a running tool its own, longer limit", async () => {
    const { stalled } = await drain(stream([{ type: "tool-call", toolCallId: "t1" }], 80));
    expect(stalled).toBeNull();
  });

  it("lets a stream that finishes normally finish", async () => {
    const { seen, stalled } = await drain(stream([{ type: "text-delta" }, { type: "text-end" }], 0));
    expect(seen).toEqual(["text-delta", "text-end"]);
    expect(stalled).toBeNull();
  });

  it("uses the thinking limit between blocks and after a tool answers", () => {
    const watch = createStallWatch(LIMITS);
    watch.see({ type: "tool-call", toolCallId: "t1" });
    expect(watch.limitMs()).toBe(120);
    watch.see({ type: "tool-result", toolCallId: "t1" });
    expect(watch.limitMs()).toBe(60);
    watch.see({ type: "text-delta" });
    expect(watch.limitMs()).toBe(20);
  });
});

describe("applyCutOffNote", () => {
  it("says the reply was cut off once, and stands alone when nothing streamed", () => {
    const once = applyCutOffNote("Every ad leads with");
    expect(once).toBe(`Every ad leads with\n\n${CUT_OFF_NOTE}`);
    expect(applyCutOffNote(once)).toBe(once);
    expect(applyCutOffNote("")).toBe(CUT_OFF_NOTE);
  });
});
