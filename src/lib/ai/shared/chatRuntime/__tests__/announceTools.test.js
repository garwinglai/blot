import { describe, it, expect } from "vitest";
import { announceTools, toolStepLabel } from "../announceTools";

describe("each tool says its status line before it runs", () => {
  it("sends the line ahead of anything the tool sends itself, its checklist included", async () => {
    const sent = [];
    const emit = (e) => sent.push(e);
    const tools = announceTools({
      generate_ad: { description: "d", execute: async () => { emit({ type: "pipeline_plan", steps: [{ label: "Drawing your ad" }] }); return "ok"; } },
    }, emit);
    expect(await tools.generate_ad.execute({})).toBe("ok");
    expect(sent.map((e) => e.type)).toEqual(["thinking", "pipeline_plan"]);
    expect(sent[0].step).toBe(toolStepLabel("generate_ad", false));
    expect(tools.generate_ad.description).toBe("d");
  });

  it("says a tool's repeat line the second time it runs in a turn", async () => {
    const sent = [];
    const tools = announceTools({ propose_strategy: { execute: async () => null } }, (e) => sent.push(e));
    await tools.propose_strategy.execute({});
    await tools.propose_strategy.execute({});
    expect(sent.map((e) => e.step)).toEqual([toolStepLabel("propose_strategy", false), toolStepLabel("propose_strategy", true)]);
    expect(sent[0].step).not.toBe(sent[1].step);
  });

  it("leaves the tools alone with no channel to send on", () => {
    const tools = { a: { execute: async () => 1 } };
    expect(announceTools(tools, null)).toBe(tools);
  });
});
