import { describe, it, expect, vi, beforeEach } from "vitest";
import { z } from "zod";

const generateObjectWithFallback = vi.fn();
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: (...a) => generateObjectWithFallback(...a) }));

const { judgeRepeats, sameBetPrompt } = await import("../sameBet");
const { writeAdIdeas } = await import("../writeAdIdeas");

// Live click-through 2026-10-02: the draft's own ads, and an idea that re-argues one in new words.
const made = ['- Made from nature, not petroleum: "Made from nature."', '- Free shipping and free returns: "Try them. Send them back free."'];
const ideas = [{ argument: "Wool and trees, not petroleum", on_image_words: "Theirs. Ours.", picture: "Pellets vs wool" }, { argument: "Machine washable", on_image_words: "Yes, the washer.", picture: "A washer" }];

beforeEach(() => generateObjectWithFallback.mockReset());

describe("the same-bet judge", () => {
  it("names an idea that re-argues a campaign ad in other words, on the fast tier with Haiku", async () => {
    generateObjectWithFallback.mockResolvedValue({ object: { ideas: [{ idea: 1, repeats: "Made from nature, not petroleum" }, { idea: 2, repeats: null }] } });
    const out = await judgeRepeats(ideas, made);
    expect(out).toEqual([{ index: 0, fault: expect.stringMatching(/^Idea 1 \("Wool and trees, not petroleum"\) argues the same reason to buy as the campaign's "Made from nature, not petroleum"/) }]);
    expect(generateObjectWithFallback.mock.calls[0][0]).toBe("fast");
    expect(generateObjectWithFallback.mock.calls[0][2]).toBe("claude-haiku");
    expect(sameBetPrompt(ideas, made)).toMatch(/new picture, a new moment or new words is the same/);
  });

  it("drops a verdict naming an ad the campaign does not have, and lists a bet with no picture plainly (2026-10-06)", async () => {
    generateObjectWithFallback.mockResolvedValue({ object: { ideas: [{ idea: 1, repeats: "Wool and trees, not petroleum" }, { idea: 2, repeats: "Free shipping and free returns" }] } });
    expect((await judgeRepeats(ideas, made)).map((r) => r.index)).toEqual([1]);
    expect(sameBetPrompt([{ argument: "A bet" }], made)).toContain("1. Argues: A bet.\n");
  });

  it("asks nothing with no campaign ads, and keeps the ideas when the judge fails", async () => {
    expect(await judgeRepeats(ideas, [])).toEqual([]);
    generateObjectWithFallback.mockImplementationOnce(async () => { throw new Error("down"); });
    expect(await judgeRepeats(ideas, made)).toEqual([]);
  });

  it("the writer sends back only the flagged idea, once", async () => {
    const element = z.object({ argument: z.string() });
    const schema = z.object({ ads: z.array(element) });
    generateObjectWithFallback
      .mockResolvedValueOnce({ object: { ads: [{ argument: "Wool and trees, not petroleum" }, { argument: "Machine washable" }] } })
      .mockResolvedValueOnce({ object: { ads: [{ argument: "Printed carbon number" }] } });
    const judge = vi.fn().mockResolvedValue([{ index: 0, fault: "repeats" }]);
    const { object } = await writeAdIdeas({ prompt: "p", schema, check: () => [], judge });
    expect(object.ads.map((a) => a.argument)).toEqual(["Printed carbon number", "Machine washable"]);
    expect(judge).toHaveBeenCalledTimes(1);
  });
});
