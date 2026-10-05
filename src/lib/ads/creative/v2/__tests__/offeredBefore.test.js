import { describe, it, expect } from "vitest";
import { offeredIn, offeredLines, offeredBefore } from "../offeredBefore";
import { offeredBlock } from "@/lib/ads/campaignFlow/prompt/phaseBrief";

const menu = (labels, product = "p1") => ({
  active_product_id: product,
  campaign_angle_pick: { current: 2, versions: [{ n: 1, options: [{ label: "an old set" }] }, { n: 2, options: labels.map((label) => ({ label })) }] },
});

describe("what the owner has already seen (dogfood 2026-10-05)", () => {
  it("reads the menu the owner saw last and the ideas offered, for this product only", () => {
    expect(offeredIn(menu(["Agencies turn you away"]), "p1")).toEqual(["Agencies turn you away"]);
    expect(offeredIn(menu(["Agencies turn you away"], "p2"), "p1")).toEqual([]);
    expect(offeredIn({ chat_ad_ideas: { product_id: "p1", ideas: [{ argument: "A morning review waiting" }] } }, "p1")).toEqual(["A morning review waiting"]);
  });

  it("keeps one line per bet, newest first: a reworded repeat is the same bet", () => {
    const lines = offeredLines([
      { metadata: menu(["One photo becomes 20 ads in 10 minutes", "Agencies turn you away"]) },
      { metadata: menu(["One product photo becomes 20 ad creatives in 10 minutes", "A media buyer you message"]) },
    ], { productId: "p1" });
    expect(lines).toEqual(["- One photo becomes 20 ads in 10 minutes", "- Agencies turn you away", "- A media buyer you message"]);
  });

  it("never throws: a history it cannot read is an empty one", async () => {
    expect(await offeredBefore({ supabase: {}, userId: "u" })).toEqual([]);
    expect(await offeredBefore(null)).toEqual([]);
  });

  it("tells the writer, and says nothing when there is nothing", () => {
    expect(offeredBlock(["- a bet"])).toContain("WHAT THIS OWNER HAS ALREADY SEEN FROM YOU");
    expect(offeredBlock([])).toBe(null);
  });

});

describe("at most one bet the owner has seen (angle round 1, 2026-10-05)", async () => {
  const { seenAgain } = await import("../offeredBefore");
  const offered = ["- One photo becomes 20 ads in 10 minutes", "- Agencies reject small spenders, Blot takes you"];
  it("lets one back and sends back the rest", () => {
    const ads = [{ argument: "One product photo becomes 20 ad creatives in 10 minutes" }, { argument: "You can't tell which ad to kill" }, { argument: "Agencies reject small spenders and Blot takes them" }];
    const out = seenAgain(ads, offered);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatch(/^Ad 3 .*and so is ad 1/);
    expect(seenAgain(ads.slice(0, 2), offered)).toEqual([]);
  });
});
