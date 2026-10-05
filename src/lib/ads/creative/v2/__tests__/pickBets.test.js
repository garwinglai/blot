import { describe, it, expect, vi, beforeEach } from "vitest";

const calls = [];
const replies = [];
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: vi.fn(async (_t, opts) => { calls.push(opts.messages); return { object: replies.shift() }; }),
}));

const { pickBets, checkPicks, pickBetsPrompt, pickBetsSchema } = await import("../pickBets");
const { renderAdWriterBrief } = await import("@/lib/ads/campaignFlow/prompt/phaseBrief");

const bets = [{ bet: "I can't tell which ad to kill", true_because: "x" }, { bet: "Agencies reject small spenders like me", true_because: "y" }, { bet: "One photo becomes 20 ads", true_because: "z" }];
const offered = ["- One photo becomes 20 ads in 10 minutes", "- Agencies reject small spenders"];

describe("picking the bets before any ad (owner call 2026-10-05)", () => {
  beforeEach(() => { calls.length = 0; replies.length = 0; });

  it("sends back a pick not on the list, a pick made twice, and more than one seen bet", () => {
    expect(checkPicks({ bets, picks: [{ bet: "Something else" }] })[0]).toMatch(/not one of your bets/);
    expect(checkPicks({ bets, picks: [{ bet: bets[0].bet }, { bet: bets[0].bet }] })[0]).toMatch(/picked twice/);
    const out = checkPicks({ bets, picks: [{ bet: bets[2].bet }, { bet: bets[1].bet }] }, offered);
    expect(out).toEqual([expect.stringMatching(/^Pick 2 .*so is pick 1\./)]);
    expect(checkPicks({ bets, picks: [{ bet: bets[0].bet }, { bet: bets[2].bet }] }, offered)).toEqual([]);
  });

  it("asks for the bets first and says a picture is not what makes one strong", () => {
    const prompt = pickBetsPrompt({ research: { sections: {} }, count: 4, offered, alreadyMade: ["- Ad one"] });
    expect(prompt).toContain("pick the 4 strongest");
    expect(prompt).toContain("How easy a bet is to picture does not make it strong");
    expect(prompt).toContain("WHAT THIS OWNER HAS ALREADY SEEN FROM YOU");
    expect(prompt).toContain("THIS CAMPAIGN'S ADS:\n- Ad one");
    expect(Object.keys(pickBetsSchema(2).shape)).toEqual(["buyer_read", "bets", "picks"]);
  });

  it("sends a refused set of picks back once", async () => {
    replies.push({ buyer_read: "b", bets, picks: [{ bet: "nope", why: "" }] }, { buyer_read: "b", bets, picks: [{ bet: bets[0].bet, why: "w" }] });
    const out = await pickBets({ research: { sections: {} }, count: 1 });
    expect(calls).toHaveLength(2);
    expect(calls[1].at(-1).content).toContain("not one of your bets");
    expect(out.picks[0].bet).toBe(bets[0].bet);
    expect(out.faults).toEqual([]);
  });

  it("hands the writer the picks in order, and leaves which reason to argue out of its hands", () => {
    const brief = renderAdWriterBrief("bets", { picks: [{ bet: "A", why: "w" }, { bet: "B" }] });
    expect(brief).toContain("1. A (w)\n2. B");
    expect(brief).toContain("Each ad's argument is its bet");
  });
});
