/**
 * Open draft ads written by the one writer (2026-10-05): ads with nothing to go on are written in
 * ONE call, so they are different bets from each other too, and every ad sees the campaign's others.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const writeChatIdeas = vi.fn();
let saved = null;
vi.mock("@/lib/ai/agents/blot/imageTools/makeChatAds", () => ({ writeChatIdeas: (...a) => writeChatIdeas(...a) }));
vi.mock("../../tools/sharedHelpers", () => ({ updateDraft: async (_s, _u, _p, mutate) => { saved = (await mutate(saved)).creatives; return saved; } }));
vi.mock("../boxReference", () => ({ boxReference: async () => null, readBoxReference: async () => null, isReferenceBox: (b) => Boolean(b?.provided_image?.use === "like_this") }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));
const writeDescribedAd = vi.fn();
vi.mock("@/lib/ads/creative/v3/describedAd", () => ({ writeDescribedAd: (...a) => writeDescribedAd(...a) }));
vi.mock("@/lib/ads/creative/v3/askedWords", () => ({ wordsTheyAsked: async () => null }));
vi.mock("@/lib/ads/creative/v2/adProfile", () => ({ researchForAd: async () => ({ sections: {} }) }));

const { writeOpenBoxes } = await import("../writeOpenBoxes");
const { otherAdLines } = await import("@/lib/ads/creative/v2/reviseAd");

const idea = (n) => ({ who: "w", feel: "f", awareness: "problem_aware", argument: `Bet ${n}`, why: "y", format: "f", why_it_stops: "s", picture: `Picture ${n}`, on_image_words: `Words ${n}`, render: "designed", photo: null, headline: "h", primary_text: "p", description: "d", cta: "SHOP_NOW", kind: "chat_demo", hook_type: "bold_claim", offer: "none" });
const built = { ad_index: 0, angle: { label: "Half the cost", hook: "Half.", design: { picture: "A receipt torn in half", render: "designed", format: "f" } }, asset_id: "a", cta: "SHOP_NOW", landing_url: "https://x.co", copy: { primary_texts: [{ text: "p" }], headlines: [{ text: "h" }] } };

beforeEach(() => {
  writeChatIdeas.mockReset().mockImplementation(async (_ctx, { count }) => ({ ideas: Array.from({ length: count }, (_, i) => idea(i + 1)) }));
});

describe("writeOpenBoxes", () => {
  it("writes added ads with nothing to go on together, against the campaign's other ads", async () => {
    saved = [built, { ad_index: 1 }, { ad_index: 2 }];
    await writeOpenBoxes({ supabase: {}, userId: "u", creativePhasePlanId: "p" }, { plan: { id: "p", plan_data: {} }, creatives: saved });
    expect(writeChatIdeas).toHaveBeenCalledTimes(1);
    expect(writeChatIdeas.mock.calls[0][1]).toMatchObject({ count: 2 });
    expect(writeChatIdeas.mock.calls[0][1].alreadyMade[0]).toMatch(/^- Half the cost: "Half\." \| picture: A receipt/);
    expect([saved[1].angle.label, saved[2].angle.label]).toEqual(["Bet 1", "Bet 2"]);
  });

  it("writes blank ads from the angles Blot chose at build, in order (one angle engine, 2026-10-30)", async () => {
    saved = [built, { ad_index: 1 }, { ad_index: 2 }];
    const angles = new Map([[2, "The gift buyer"], [1, "The skeptic who tried three"]]);
    await writeOpenBoxes({ supabase: {}, userId: "u", creativePhasePlanId: "p" }, { plan: { id: "p", plan_data: {} }, creatives: saved, angles });
    expect(writeChatIdeas.mock.calls[0][1]).toMatchObject({ count: 2, angles: ["The skeptic who tried three", "The gift buyer"] });
  });

  it("labels each blank ad with the short name Blot gave it", async () => {
    saved = [built, { ad_index: 1 }, { ad_index: 2 }];
    const angles = new Map([[1, "The skeptic who tried three"], [2, "The gift buyer"]]);
    await writeOpenBoxes({ supabase: {}, userId: "u", creativePhasePlanId: "p" }, { plan: { id: "p", plan_data: {} }, creatives: saved, angles, names: new Map([[1, "Skeptics"]]) });
    expect([saved[1].angle.label, saved[2].angle.label]).toEqual(["Skeptics", "Bet 2"]);
  });

  it("writes an ad that has its own angle on its own", async () => {
    saved = [built, { ad_index: 1, angle: { label: "Free returns" } }, { ad_index: 2 }];
    await writeOpenBoxes({ supabase: {}, userId: "u", creativePhasePlanId: "p" }, { plan: { id: "p", plan_data: {} }, creatives: saved });
    expect(writeChatIdeas).toHaveBeenCalledTimes(2);
    expect(writeChatIdeas.mock.calls.some(([, a]) => /This ad argues: Free returns/.test(a.ownerSaid || ""))).toBe(true);
  });
});

describe("a picture the owner described (item 6)", () => {
  it("is written as exactly the ad they described, keeping the box's line and angle (owner call 2026-10-11)", async () => {
    writeDescribedAd.mockReset().mockResolvedValue({ idea: { ...idea(1), build: "picture", image_prompt: "A dog asleep on the box", on_image_words: "Free." }, checkThese: [] });
    saved = [{ ad_index: 0, angle: { label: "Free returns", hook: "Free.", picture_direction: "A dog asleep on the box" } }];
    await writeOpenBoxes({ supabase: {}, userId: "u", creativePhasePlanId: "p" }, { plan: { id: "p", plan_data: {} }, creatives: saved });
    expect(writeChatIdeas).not.toHaveBeenCalled();
    expect(writeDescribedAd.mock.calls[0][0]).toMatchObject({ description: "A dog asleep on the box", words: "Free.", copy: true });
    expect(saved[0].angle).toMatchObject({ label: "Free returns", design: { build: "picture", image_prompt: "A dog asleep on the box" } });
  });
});

describe("the other ads the writer sees", () => {
  it("carries each ad's picture, and says when it is a carousel", () => {
    const lines = otherAdLines([built, { ad_index: 1, angle: { label: "Wool", hook: "Wool.", design: { picture: "Raw wool" }, cards: [{}, {}, {}] } }], 5);
    expect(lines[1]).toBe('- Wool: "Wool." | picture: a carousel of 3 cards, card 1 Raw wool');
  });
});
