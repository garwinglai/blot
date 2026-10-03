/**
 * generate_ad on the v2 road: one light question, then the whole ad.
 *
 * `owner_said` is a QUOTE rather than a checkbox because a checkbox gets ticked to get past a
 * gate, and a quote has to come from a real reply. The words gate is gone (owner call 2026-10-02):
 * the writer writes the words, so the chat has none to show first.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const generateAdImage = vi.fn();
const makeChatAds = vi.fn();
const resolveAdProduct = vi.fn();
vi.mock("../generateAdImage", () => ({ generateAdImage: (...a) => generateAdImage(...a) }));
vi.mock("../makeChatAds", () => ({ makeChatAds: (...a) => makeChatAds(...a) }));
vi.mock("@/lib/ads/creative/v2/chatAdIdeas", async (orig) => ({ ...(await orig()) }));
vi.mock("../resolveAdProduct", () => ({ resolveAdProduct: (...a) => resolveAdProduct(...a) }));
vi.mock("../imageProgress", () => ({
  startImageProgress: () => ({ next: () => {}, finish: () => {}, clear: () => {} }),
  claimBatchRow: () => ({ start: () => {}, done: () => {}, fail: () => {} }),
}));

const { createGenerateAdTool } = await import("../generateAd");
const run = (args) => createGenerateAdTool({}).execute({ product_ids: ["p1"], ...args }).then(JSON.parse);

const drawn = { ads: [{ entry: { id: "img_1" }, idea: { argument: "Time saved" }, ad: { hook: "Done by 9", primary_text: "pt", headline: "h", description: "d", cta: "SHOP_NOW" } }], checkThese: [] };

beforeEach(() => {
  generateAdImage.mockReset().mockResolvedValue({ ok: true, entry: { id: "old_1" } });
  makeChatAds.mockReset().mockResolvedValue(drawn);
  resolveAdProduct.mockReset().mockResolvedValue({ ok: true, productId: "p1", productUrls: ["https://x/p.png"], title: "Pad" });
});

describe("the one question", () => {
  it("asks before making anything, and spends nothing", async () => {
    const out = await run({});
    expect(out.error).toBe("needs_owner_input");
    expect(makeChatAds).not.toHaveBeenCalled();
    expect(generateAdImage).not.toHaveBeenCalled();
  });

  it("offers ideas outside a campaign, one question on a live one, and takes 'you pick' as an answer", async () => {
    const { do_this_next: next } = await run({});
    expect(next).toMatch(/propose_ad_ideas/);
    expect(next).toMatch(/live campaign[^.]*\. then ask ONE short question|ONE short question/i);
    expect(next).toMatch(/you pick/i);
    expect(next).toMatch(/Never ask them for a photo/);
  });

  it("no longer asks for the words", async () => {
    const out = await run({ owner_said: "just make it" });
    expect(out.error).toBeUndefined();
    expect(makeChatAds).toHaveBeenCalledTimes(1);
  });
});

describe("the v2 road", () => {
  it("hands the writer the owner's words and their picture, never its own", async () => {
    await run({ owner_said: "about speed", picture: "a split screen", results_say: "price ads tiring" });
    const [, args] = makeChatAds.mock.calls[0];
    expect(args).toMatchObject({ ownerSaid: "about speed", picture: "a split screen", resultsSay: "price ads tiring", count: 1, aspectRatio: "4:5" });
    expect(args.product.productId).toBe("p1");
  });

  it("returns the image for the card and the copy for the reply", async () => {
    const out = await run({ owner_said: "go" });
    expect(out.generated_images).toEqual([{ id: "img_1" }]);
    expect(out.ads[0]).toMatchObject({ image_id: "img_1", argues: "Time saved", on_the_image: "Done by 9", headline: "h", button: "SHOP_NOW" });
    expect(out.say).toMatch(/Never rewrite it/);
  });

  it("makes a set in one call, capped", async () => {
    await run({ owner_said: "three please", count: 9 });
    expect(makeChatAds.mock.calls[0][1].count).toBe(4);
  });

  it("passes a product it cannot pin down back as a question", async () => {
    resolveAdProduct.mockResolvedValue({ ok: false, error: "Couldn't pin down", suggestion: "Ask which one" });
    const out = await run({ owner_said: "go", product_ids: undefined, product_name: "pad" });
    expect(out.error).toMatch(/pin down/);
    expect(makeChatAds).not.toHaveBeenCalled();
  });

  it("says plainly when nothing was drawn", async () => {
    makeChatAds.mockResolvedValue({ ads: [{ entry: null, idea: { argument: "x" }, ad: {}, error: "timed out" }], checkThese: [] });
    const out = await run({ owner_said: "go" });
    expect(out.error).toMatch(/Couldn't draw/);
    expect(out.suggestion).toBe("timed out");
  });

  it("names lines still flagged after the rewrite", async () => {
    makeChatAds.mockResolvedValue({ ...drawn, checkThese: ["Ad 1 says 6 a week"] });
    const out = await run({ owner_said: "go" });
    expect(out.check_these).toEqual(["Ad 1 says 6 a week"]);
  });
});

it("a screenshot goes on the one writer, placed as the real image (migration item 4)", async () => {
  await run({ owner_said: "put it on a phone", screen_image_url: "https://x/s.png" });
  expect(generateAdImage).not.toHaveBeenCalled();
  expect(makeChatAds.mock.calls[0][1].screenUrl).toBe("https://x/s.png");
});

describe("a picked idea", () => {
  const offered = { metadata: { chat_ad_ideas: { product_id: "p9", ideas: [{ argument: "One" }, { argument: "Two" }, { argument: "Three" }] } } };
  const pick = (args) => createGenerateAdTool({ conversation: offered }).execute({ owner_said: "Make idea 2", ...args }).then(JSON.parse);

  it("is drawn exactly as offered, for the product it was written for", async () => {
    await pick({ idea_numbers: [2] });
    const [, args] = makeChatAds.mock.calls[0];
    expect(args.ideas).toEqual([{ argument: "Two" }]);
    expect(args.count).toBe(1);
    expect(resolveAdProduct.mock.calls[0][1].productIds).toEqual(["p9"]);
  });

  it("'Make all of them' draws every one", async () => {
    await pick({ idea_numbers: [1, 2, 3] });
    expect(makeChatAds.mock.calls[0][1].ideas.map((i) => i.argument)).toEqual(["One", "Two", "Three"]);
  });

  it("asks for a fresh set when the ideas are gone", async () => {
    const out = await createGenerateAdTool({ conversation: null }).execute({ owner_said: "Make idea 2", idea_numbers: [2] }).then(JSON.parse);
    expect(out.error).toMatch(/aren't on record/);
    expect(makeChatAds).not.toHaveBeenCalled();
  });
});

describe("a picked idea the owner changed (live test 2026-10-02)", () => {
  const offered = { metadata: { chat_ad_ideas: { product_id: "p1", ideas: [
    { argument: "Ads that fix themselves", on_image_words: "", picture: "A phone card" },
    { argument: "Your morning review, done", on_image_words: "Your morning review, already done.", picture: "A designed phone chat: Blot reads \"Pause ad set B?\" with Approve and Deny." },
  ] } } };
  const pick = (args) => createGenerateAdTool({ conversation: offered }).execute({ owner_said: "the second one", idea_numbers: [2], ...args }).then(JSON.parse);

  it("is rewritten with the change, starting from that idea, not drawn as offered", async () => {
    await pick({ change: "early morning with coffee" });
    const call = makeChatAds.mock.calls[0][1];
    expect(call.ideas).toBeUndefined();
    expect(call.ownerSaid).toMatch(/^early morning with coffee\. Start from this idea: Your morning review, done\. On the image: "Your morning review, already done\."\. Picture: A designed phone chat/);
    expect(call.picture).toBeUndefined();
  });

  it("a plain pick is drawn exactly as offered", async () => {
    await pick({});
    expect(makeChatAds.mock.calls[0][1].ideas.map((i) => i.argument)).toEqual(["Your morning review, done"]);
  });
});
