/**
 * propose_ad_ideas: a few different angles, written by the one writer, saved, and printed in code
 * with buttons that answer by number.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const writeChatIdeas = vi.fn();
const saveChatAdIdeas = vi.fn();
vi.mock("../makeChatAds", () => ({ writeChatIdeas: (...a) => writeChatIdeas(...a) }));
vi.mock("../resolveAdProduct", () => ({ resolveAdProduct: async () => ({ ok: true, productId: "p1", productUrls: [], title: "Pad" }) }));
vi.mock("../imageProgress", () => ({ startImageProgress: () => ({ finish: () => {}, clear: () => {} }) }));
vi.mock("@/lib/ads/creative/v2/chatAdIdeas", async (orig) => ({ ...(await orig()), saveChatAdIdeas: (...a) => saveChatAdIdeas(...a) }));

const { createProposeAdIdeasTool, AD_IDEAS_TO_OFFER } = await import("../proposeAdIdeas");
const { renderAdIdeasDocument, pickIdeas } = await import("@/lib/ads/creative/v2/chatAdIdeas");

const ideas = [
  { argument: "Wool, not plastic", on_image_words: "Wool. Not plastic.", format: "street photo, feet mid-stride", who: "eco shoppers", why: "They want shoes without the plastic guilt.", why_it_stops: "A familiar shoe, an unexpected material.", awareness: "problem aware" },
  { argument: "One pair, whole trip", on_image_words: "", format: "packed carry-on" },
  { argument: "Into the wash", on_image_words: "Yes, in the machine.", format: "shoe going into a washer" },
];

beforeEach(() => {
  writeChatIdeas.mockReset().mockResolvedValue({ ideas, checkThese: [] });
  saveChatAdIdeas.mockReset().mockResolvedValue({ persisted: true });
});

describe("propose_ad_ideas", () => {
  it("writes a range with the one writer, saves it, and parks the list for the reply", async () => {
    const ctx = {};
    const out = JSON.parse(await createProposeAdIdeasTool(ctx).execute({ product_ids: ["p1"], owner_asked: "something for travelers" }));
    expect(writeChatIdeas.mock.calls[0][1]).toMatchObject({ kind: "ideas", ownerSaid: "something for travelers", count: AD_IDEAS_TO_OFFER });
    expect(saveChatAdIdeas.mock.calls[0][1]).toEqual({ productId: "p1", planId: null, adIndex: null, ideas });
    expect(ctx.adIdeasDocument).toMatch(/1\. \*\*Wool, not plastic\*\*/);
    // Blot talks about the ideas from their reasons, and the list stays in code (owner call 2026-10-26).
    expect(out.ideas[0]).toEqual({ n: 1, argues: "Wool, not plastic", for: "eco shoppers", why: "They want shoes without the plastic guilt.", stops_the_scroll: "A familiar shoe, an unexpected material.", they_know: "problem aware" });
    expect(out.do_this_next).toMatch(/which one you would make first and why/);
    expect(out.do_this_next).toMatch(/Never list them/);
    expect(out.do_this_next).toMatch(/combine: true/);
  });
});

describe("the ideas list", () => {
  const doc = renderAdIdeasDocument(ideas);

  it("shows each idea's argument, its words and its picture", () => {
    expect(doc).toMatch(/On the image: "Wool\. Not plastic\."/);
    expect(doc).toMatch(/No words on the image/);
    expect(doc).toMatch(/packed carry-on/);
  });

  it("has no buttons in plain chat: the owner answers in words (owner call 2026-10-02)", () => {
    expect(doc).not.toContain("/action/say");
    expect(doc).toMatch(/Tell me which to make, mix two into one, change one, or tell me your own idea/);
  });

  it("has no buttons on a draft's ad either, and names the ad (owner call 2026-10-02)", () => {
    const draftDoc = renderAdIdeasDocument(ideas, { adNumber: 4 });
    expect(draftDoc).not.toContain("/action/say");
    expect(draftDoc).toMatch(/Tell me which to build for Ad 4/);
  });

  it("shows why under an idea that has one, as a nested bullet so it never folds into the line", () => {
    expect(doc).toContain("1. **Wool, not plastic** · On the image: \"Wool. Not plastic.\" · street photo, feet mid-stride\n   - Why: They want shoes without the plastic guilt.");
    expect(doc).not.toMatch(/2\. \*\*One pair, whole trip\*\*[^\n]*\n   - Why/);
  });

  it("prints nothing for no ideas", () => {
    expect(renderAdIdeasDocument([])).toBe("");
  });

  it("picks by number, once each, skipping numbers not on record", () => {
    expect(pickIdeas(ideas, [3, 1, 3, 9]).map((i) => i.argument)).toEqual(["Into the wash", "Wool, not plastic"]);
  });
});

describe("propose_ad_ideas on a campaign draft", () => {
  it("offers ideas for the draft's open ad, a new bet from its other ads, and saves where they're for", async () => {
    const scope = await import("../../creativePhase/tools/draftAdScope");
    const spy = vi.spyOn(scope, "loadDraftAdScope").mockResolvedValue({
      planId: "plan1", plan: { id: "plan1", plan_data: {} }, adIndex: 2,
      creatives: [{ ad_index: 0, angle: { label: "Straight answers", hook: "Ask it." } }, { ad_index: 2 }],
    });
    const ctx = {};
    const out = JSON.parse(await createProposeAdIdeasTool(ctx).execute({ owner_asked: null }));
    expect(writeChatIdeas.mock.calls[0][1].alreadyMade.join(" ")).toMatch(/Straight answers/);
    expect(saveChatAdIdeas.mock.calls[0][1]).toMatchObject({ planId: "plan1", adIndex: 2 });
    expect(out.for_ad).toBe("Ad 3");
    expect(out.do_this_next).toMatch(/build_ad_from_idea/);
    expect(ctx.adIdeasDocument).toMatch(/Tell me which to build for Ad 3/);
    spy.mockRestore();
  });
});

describe("the ideas list as the chat shows it", () => {
  it("puts each idea on one line and never doubles the writer's quote marks (live test 2026-10-02)", () => {
    const doc = renderAdIdeasDocument([{ argument: "Too small for agencies", on_image_words: '"Too small for every agency."', format: "Quote card" }, { argument: "Morning fixes", on_image_words: "", format: "Phone mockup" }]);
    expect(doc).toContain('1. **Too small for agencies** · On the image: "Too small for every agency." · Quote card');
    expect(doc).toContain("2. **Morning fixes** · No words on the image · Phone mockup");
  });
});
