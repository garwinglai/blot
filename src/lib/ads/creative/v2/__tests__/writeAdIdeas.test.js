import { describe, it, expect, vi, beforeEach } from "vitest";

const calls = [];
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async (_tier, opts) => { calls.push(opts.messages); return { object: { ads: [{ n: calls.length }] } }; }),
}));

const { writeAdIdeas, adWriterPrompt } = await import("../writeAdIdeas");

describe("the one ad writer", () => {
  beforeEach(() => { calls.length = 0; });

  it("writes once when the set passes", async () => {
    const out = await writeAdIdeas({ prompt: "P", schema: {}, check: () => [] });
    expect(calls).toHaveLength(1);
    expect(out.faults).toEqual([]);
  });

  it("sends a refused set back once, with what was wrong, and reports what is still wrong", async () => {
    const out = await writeAdIdeas({ prompt: "P", schema: {}, check: (o) => (o.ads[0].n === 1 ? ["Too long."] : []) });
    expect(calls).toHaveLength(2);
    expect(calls[1].at(-1).content).toContain("Too long.");
    expect(out).toMatchObject({ firstFaults: ["Too long."], faults: [] });
  });

  it("sends the client, the offer, the owner's ask and the brief, and nothing from the chat", () => {
    const research = { intake: { daily_budget_cents: 5000 }, sections: {} };
    const prompt = adWriterPrompt({ kind: "menu", research, ownerAsked: "show the morning review" });
    expect(prompt).toContain("[OFFER]");
    expect(prompt).toContain('"show the morning review"');
    expect(prompt).toContain("Get inside the buyer's head first.");
    expect(prompt).not.toMatch(/SHOT MENU|BUSINESS CONTEXT|Colors:/);
    expect(adWriterPrompt({ kind: "menu", research })).not.toContain("[THE OWNER ASKED]");
  });
});
