import { describe, it, expect } from "vitest";
import { menuTake } from "../menuTake";
import { renderAngleOptionsDocument } from "@/lib/ads/campaignFlow/prompt/renderAngleOptionsDocument";
import { changedPick } from "@/lib/ai/agents/blot/imageTools/generateAd";

describe("Blot talks about a campaign's ads (owner call 2026-10-26)", () => {
  it("hands the chat why each ad exists, and how to talk without retelling the checklist", () => {
    const out = menuTake([{ argument: "Fixed price", who: "first-time remodelers", why: "Surprise costs scare them.", why_it_stops: "A number that never moves." }]);
    expect(out.ads).toEqual([{ argues: "Fixed price", for: "first-time remodelers", why: "Surprise costs scare them.", stops_the_scroll: "A number that never moves." }]);
    expect(out.talk).toMatch(/which you would run first and why/);
    expect(out.talk).toMatch(/Never list them/);
    expect(out).not.toHaveProperty("say_nothing_more");
  });
});

describe("mixing picked ideas", () => {
  const picked = [{ argument: "Fixed price", picture: "a signed quote" }, { argument: "Done in weeks", picture: "a calendar" }];
  it("makes ONE ad when they asked to combine", () => {
    const text = changedPick(picked, "", { combine: true });
    expect(text).toMatch(/^Make ONE ad that combines these ideas/);
    expect(text).not.toMatch(/one ad each/);
  });
  it("keeps one ad each otherwise", () => {
    expect(changedPick(picked, "warmer")).toMatch(/^warmer\. Start from these ideas, one ad each/);
  });
});

describe("the campaign menu's opener", () => {
  const anglePick = {
    current: 1,
    versions: [{ n: 1, at: "2026-01-01", heard: "Got it.", buyer_read: "Homeowners tired of delays.", options: [{ label: "Fixed price" }] }],
  };
  const concepts = { current: 1, versions: [{ n: 1, at: "2099-01-01", concepts: [{ id: "1", angle: "Fixed price", angle_index: 0, hook: "The price you sign" }] }] };
  it("uses Blot's own take in place of the fixed headline and buyer paragraph", () => {
    const doc = renderAngleOptionsDocument({ anglePick, concepts, take: "I'd run the price ad first." });
    expect(doc).toContain("I'd run the price ad first.");
    expect(doc).not.toContain("How would you like to advertise?");
    expect(doc).not.toContain("Who I wrote these for");
    expect(doc).toContain("blot-pick");
  });
  it("keeps the fixed headline when Blot gave no take", () => {
    const doc = renderAngleOptionsDocument({ anglePick, concepts });
    expect(doc).toContain("How would you like to advertise?");
    expect(doc).toContain("Who I wrote these for");
  });
});

describe("an idea shaped with Blot keeps what was agreed (live 2026-10-26)", async () => {
  const { theirOwnWords, shapedWithBlot } = await import("../ownerQuote");
  const history = [
    { role: "user", content: "what about an ad where someone wears the wool runners on a long travel day, like airport to dinner?" },
    { role: "assistant", content: 'I\'d put **"Airport to dinner. Same shoes."** on it, as a split.' },
  ];
  const agreed = 'A split: airport on the left, dinner on the right. Line on the image: "Airport to dinner. Same shoes."';
  it("keeps the agreed version when its line is one Blot showed them", () => {
    expect(shapedWithBlot(history, agreed)).toBe(true);
    expect(theirOwnWords(history, agreed)).toBe(agreed);
  });
  it("still swaps a retelling whose line Blot never showed for their own words", () => {
    const invented = 'Someone wears the wool runners on a long travel day. Line: "Fly in comfort with Allbirds."';
    expect(shapedWithBlot(history, invented)).toBe(false);
    expect(theirOwnWords(history, invented)).toBe(history[0].content);
  });
  it("needs a quoted line to count as shaped", () => {
    expect(shapedWithBlot(history, "a split at the airport and dinner")).toBe(false);
  });
});
