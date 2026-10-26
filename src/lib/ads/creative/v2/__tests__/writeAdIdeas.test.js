import { describe, it, expect, vi, beforeEach } from "vitest";

const calls = [];
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async (_tier, opts) => { calls.push(opts.messages); return { object: { ads: [{ n: calls.length }] } }; }),
}));

const { writeAdIdeas, adWriterPrompt, withoutFaultedAds } = await import("../writeAdIdeas");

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

  it("rewrites only the ads at fault and keeps the rest as checked", async () => {
    const { z } = await import("zod");
    const schema = z.object({ ads: z.array(z.object({ argument: z.string(), n: z.number() })) });
    const { generateObjectWithFallback } = await import("@/lib/ai/core/router");
    generateObjectWithFallback.mockImplementationOnce(async (_t, opts) => { calls.push(opts.messages); return { object: { ads: [{ argument: "a", n: 1 }, { argument: "b", n: 99 }, { argument: "c", n: 3 }] } }; })
      .mockImplementationOnce(async (_t, opts) => { calls.push(opts.messages); expect(opts.schema).not.toBe(schema); return { object: { ads: [{ argument: "b", n: 2 }] } }; });
    const check = (o) => o.ads.filter((ad) => ad.n === 99).map(() => "Invented number.");
    const out = await writeAdIdeas({ prompt: "P", schema, check });
    expect(calls).toHaveLength(2);
    expect(calls[1].at(-1).content).toContain('ad 2 ("b")');
    expect(out.object.ads.map((a) => a.n)).toEqual([1, 2, 3]);
    expect(out.faults).toEqual([]);
  });

  it("sends the whole set back when a fault belongs to the set, and stops after two repairs", async () => {
    const check = () => ["Two ads share a picture."];
    const out = await writeAdIdeas({ prompt: "P", schema: {}, check });
    expect(calls).toHaveLength(3);
    expect(calls[1].at(-1).content).toContain("Send the whole set again");
    expect(out.faults).toEqual(["Two ads share a picture."]);
  });

  it("repairs once, and reports what the repair left instead of chasing it (owner call 2026-10-11)", async () => {
    // Each draft is numbered by the call that wrote it: 1 too long, 2 a new fault.
    const byDraft = { 1: ["Too long."], 2: ["Quote as headline."], 3: [] };
    const out = await writeAdIdeas({ prompt: "P", schema: {}, check: (o) => byDraft[o.ads[0].n] || [], repairs: 1 });
    expect(calls).toHaveLength(2);
    expect(out.faults).toEqual(["Quote as headline."]);
  });

  it("sends the judge's findings and the checks' back in one repair of only the ads at fault", async () => {
    const { z } = await import("zod");
    const schema = z.object({ ads: z.array(z.object({ argument: z.string() })) });
    const { generateObjectWithFallback } = await import("@/lib/ai/core/router");
    const reply = (object) => async (_t, opts) => { calls.push(opts.messages); return { object }; };
    generateObjectWithFallback.mockImplementationOnce(reply({ ads: [{ argument: "agency" }, { argument: "photo" }, { argument: "chat" }] }))
      .mockImplementationOnce(reply({ ads: [{ argument: "morning" }, { argument: "fear" }] }));
    const check = (o) => o.ads.filter((a) => a.argument === "photo").map(() => "Repeats Ad 1.");
    const judge = async (o) => o.ads.flatMap((a, index) => (a.argument === "chat" ? [{ index, fault: "Re-argues Ad 1." }] : []));
    const out = await writeAdIdeas({ prompt: "P", schema, check, judge, repairs: 1 });
    expect(calls).toHaveLength(2);
    expect(calls[1].at(-1).content).toContain("Repeats Ad 1.");
    expect(calls[1].at(-1).content).toContain("Re-argues Ad 1.");
    expect(out.object.ads.map((a) => a.argument)).toEqual(["agency", "morning", "fear"]);
    expect(out.faults).toEqual([]);
  });

  it("fixes an em dash or a semicolon in code, never by a rewrite", async () => {
    const { plainPunctuation } = await import("../writeAdIdeas");
    const out = plainPunctuation({ ads: [{ headline: "Fast — and cheap", primary_text: "It works; really.", image_prompt: "a; b" }] });
    expect(out.ads[0]).toEqual({ headline: "Fast, and cheap", primary_text: "It works. Really.", image_prompt: "a; b" });
  });

  it("takes out only the ads still at fault, and keeps a set whose fault is the set's own", () => {
    const check = (o) => [...o.ads.filter((a) => a.n === 99).map(() => "Invented rate."), ...(o.ads.length > 3 ? ["Too many."] : [])];
    expect(withoutFaultedAds({ ads: [{ n: 1 }, { n: 99 }, { n: 3 }] }, check).ads.map((a) => a.n)).toEqual([1, 3]);
    expect(withoutFaultedAds({ ads: [{ n: 1 }, { n: 2 }, { n: 3 }, { n: 4 }, { n: 99 }] }, check)).toBe(null);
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
