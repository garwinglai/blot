import { describe, it, expect } from "vitest";
import { evaluateFreshChatNudge } from "../freshChatNudge";

// Build a history of `pairs` user+assistant exchanges, cycling the assistant's active_campaign_id
// through `campaignIds` so we control both breadth (distinct campaigns) and length (user turns).
function history(pairs, campaignIds) {
  const out = [];
  for (let i = 0; i < pairs; i++) {
    out.push({ role: "user", content: "q" });
    out.push({ role: "assistant", content: "a", metadata: { active_campaign_id: campaignIds[i % campaignIds.length] } });
  }
  return out;
}

describe("evaluateFreshChatNudge", () => {
  it("does not nudge without a campaign in context", () => {
    const r = evaluateFreshChatNudge({ history: history(20, ["a", "b", "c"]), activeCampaignId: null });
    expect(r.shouldNudge).toBe(false);
  });

  it("does not nudge a long SINGLE-campaign deep-dive (breadth, not length)", () => {
    const r = evaluateFreshChatNudge({ history: history(30, ["a"]), activeCampaignId: "a" });
    expect(r.distinctCampaigns).toBe(1);
    expect(r.userTurns).toBeGreaterThanOrEqual(12);
    expect(r.shouldNudge).toBe(false); // long but focused — never nudge
  });

  it("does not nudge multiple campaigns when the thread is still short", () => {
    const r = evaluateFreshChatNudge({ history: history(4, ["a", "b", "c"]), activeCampaignId: "c" });
    expect(r.distinctCampaigns).toBe(3);
    expect(r.userTurns).toBeLessThan(12);
    expect(r.shouldNudge).toBe(false);
  });

  it("nudges when the thread is long AND has spanned 3+ campaigns", () => {
    const r = evaluateFreshChatNudge({ history: history(14, ["a", "b", "c"]), activeCampaignId: "c" });
    expect(r.distinctCampaigns).toBe(3);
    expect(r.userTurns).toBeGreaterThanOrEqual(12);
    expect(r.shouldNudge).toBe(true);
  });

  it("counts the current campaign even if it's new to the thread", () => {
    // History touched a, b over 13 exchanges; the current turn is a 3rd campaign 'c'.
    const r = evaluateFreshChatNudge({ history: history(13, ["a", "b"]), activeCampaignId: "c" });
    expect(r.distinctCampaigns).toBe(3);
    expect(r.shouldNudge).toBe(true);
  });

  it("debounces: does not re-nudge at the same breadth it last fired", () => {
    const h = history(14, ["a", "b", "c"]);
    expect(evaluateFreshChatNudge({ history: h, activeCampaignId: "c", shownAtBreadth: 3 }).shouldNudge).toBe(false);
    // ...but re-nudges once a 4th distinct campaign joins the thread.
    const h2 = [...h, { role: "user", content: "q" }, { role: "assistant", content: "a", metadata: { active_campaign_id: "d" } }];
    expect(evaluateFreshChatNudge({ history: h2, activeCampaignId: "d", shownAtBreadth: 3 }).shouldNudge).toBe(true);
  });
});
