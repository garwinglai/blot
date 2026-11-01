import { describe, it, expect } from "vitest";
import { buttonsIn, ownerPrompt } from "../owner";
import { assertAllowed } from "../session";
import { settle } from "../judge";
import { means, tally } from "../report";
import { cardsIn } from "../collect";
import { flagsFor, renderTranscript } from "../transcript";
import { pick, byAccount, SCENARIOS } from "../scenarios";
import { firstBody } from "../setup";

describe("buttonsIn", () => {
  it("reads every say-button as the text a tap sends", () => {
    expect(buttonsIn("Pick one [Use it](/action/say?text=Use%20it%20in%20the%20ads) or [No](/action/say?text=No%20offer)")).toEqual(["Use it in the ads", "No offer"]);
  });
  it("ignores ordinary links", () => expect(buttonsIn("[site](https://blot.dev)")).toEqual([]));
});

describe("assertAllowed", () => {
  it("lets chat, conversations and draft drawing through", () => {
    for (const p of ["/api/chat/stream", "/api/conversations", "/api/cohort-drafts/abc-123/run-generation"]) expect(() => assertAllowed(p)).not.toThrow();
  });
  it("refuses anything that could push or execute", () => {
    for (const p of ["/api/plans/x/push", "/api/campaign-actions/execute", "/api/chat/stream/../push"]) expect(() => assertAllowed(p)).toThrow();
  });
});

describe("settle", () => {
  it("keeps a verdict both orders agree on", () => {
    expect(settle({ winner: "X" }, { winner: "Y" })).toBe("a");
    expect(settle({ winner: "Y" }, { winner: "X" })).toBe("b");
  });
  it("calls a split verdict a tie", () => {
    expect(settle({ winner: "X" }, { winner: "X" })).toBe("tie");
    expect(settle({ winner: "tie" }, { winner: "Y" })).toBe("tie");
  });
});

describe("report math", () => {
  it("averages each key and skips nulls", () => {
    const m = means([{ scores: { goal: 4, ads: null } }, { scores: { goal: 2, ads: 5 } }]);
    expect(m.goal).toBe(3);
    expect(m.ads).toBe(5);
  });
  it("tallies verdicts", () => expect(tally(["a", "b", "tie", "b"])).toEqual({ a: 1, b: 2, tie: 1 }));
});

describe("cardsIn and flags", () => {
  it("names an approval card", () => {
    expect(cardsIn({ pending_action: { payload: { action_type: "pause", entity_name: "Ad 2" } } })[0]).toMatch(/approval card waiting: pause on Ad 2/);
  });
  it("flags a claimed change with no card, and an em dash", () => {
    const flags = flagsFor({ turns: [{ blot: "I've paused Ad 2 — done.", status: 200, seconds: 10, approval: false }], stopped: "met" });
    expect(flags.join(" ")).toMatch(/no approval card/);
    expect(flags.join(" ")).toMatch(/em dash/);
  });
  it("does not flag the claim when a card is shown", () => {
    expect(flagsFor({ turns: [{ blot: "I've paused it once you approve.", status: 200, seconds: 5, approval: true }] })).toEqual([]);
  });
  it("renders what showed up on screen", () => {
    expect(renderTranscript([{ owner: "hi", blot: "yo", seconds: 3, cards: ["2 ad image(s) shown"] }])).toContain("[on screen: 2 ad image(s) shown]");
  });
});

describe("scenarios", () => {
  // 20, plus 4 that move between topics in one chat (step 7, 2026-11-01).
  it("has 24 with unique ids", () => {
    expect(SCENARIOS).toHaveLength(24);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(24);
  });
  it("brings in the scenario a picked one depends on", () => expect(pick(["D2"]).map((s) => s.id)).toEqual(["C1", "D2"]));
  it("keeps C1 before the drafts on its account", () => {
    const blot = byAccount(SCENARIOS).get("blot").map((s) => s.id);
    expect(blot.indexOf("C1")).toBeLessThan(blot.indexOf("D1"));
  });
  it("anchors an @-mention to the product", () => {
    const body = firstBody({ scenario: { opener: "Create a campaign for @Blot" }, product: { id: "p1" }, conversationId: "c1", pageContext: null });
    expect(body.mentions.products).toEqual(["p1"]);
  });
  it("tells the owner never to approve a card", () => {
    expect(ownerPrompt({ scenario: SCENARIOS[0], transcript: "", last: { text: "x", buttons: [], cards: [] } })).toMatch(/Never approve an approval card/);
  });
});
