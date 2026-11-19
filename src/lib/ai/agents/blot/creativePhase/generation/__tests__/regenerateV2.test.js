/**
 * "Regenerate ad" on the v2 road: the one writer redoes the ad, only the parts asked for come back
 * as proposals, and a redrawn picture carries the words the owner chose.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const writeAdIdeas = vi.fn();
const renderV2Creative = vi.fn();
const saveImageToAssets = vi.fn();
vi.mock("@/lib/ads/creative/v2/writeAdIdeas", async (orig) => ({ ...(await orig()), writeAdIdeas: (...a) => writeAdIdeas(...a) }));
vi.mock("@/lib/ads/creative/v2/render/renderV2Creative", () => ({ renderV2Creative: (...a) => renderV2Creative(...a) }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets: (...a) => saveImageToAssets(...a) }));
vi.mock("@/lib/ads/creative/v2/adProfile", () => ({ buildAdProfile: async () => ({ sections: { product: { title: "Pad", price_display: "$49" } } }) }));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({ resolveBrandLogoUrl: async () => null }));
vi.mock("@/services/brand/businessFacts", () => ({ loadCustomerQuotes: async () => [] }));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetUrls: async () => ({}) }));
vi.mock("@/lib/brand/buildBrandKit", () => ({ buildBrandKit: async () => ({ business_name: "Acme" }) }));
const readReference = vi.fn();
vi.mock("@/lib/ads/creative/v2/reference/readReference", () => ({ readReference: (...a) => readReference(...a) }));

const { regenerateV2, wordsChoice } = await import("../regenerateV2");
const { reviseBrief, currentAdLines } = await import("@/lib/ads/creative/v2/reviseBrief");
const { otherAdLines, samePicture } = await import("@/lib/ads/creative/v2/reviseAd");

const idea = {
  who: "w", feel: "f", awareness: "problem_aware", argument: "Time saved", why: "y", format: "chat", why_it_stops: "s",
  picture: "A phone chat", on_image_words: "New words", image_prompt: 'A phone chat reading "New words".',
  headline: "New headline", primary_text: "New primary", description: "New desc", cta: "SHOP_NOW", kind: "chat_demo", hook_type: "bold_claim", offer: "none",
};
const v2Box = {
  ad_index: 1, angle: { label: "Time saved", hook: "Done by 9", design: { picture: "A chat", render: "designed", format: "chat" } },
  copy: { headlines: [{ text: "Old headline" }], primary_texts: [{ text: "Old primary" }], descriptions: [{ text: "Old desc" }] },
};
const creatives = [{ ad_index: 0, angle: { label: "Price", hook: "Half the cost" } }, v2Box];
const args = { supabase: {}, userId: "u", plan: { id: "plan-1234", plan_data: {} }, box: v2Box, creatives };

beforeEach(() => {
  writeAdIdeas.mockReset().mockResolvedValue({ object: { buyer_read: "b", ads: [idea] }, firstFaults: [], faults: [] });
  renderV2Creative.mockReset().mockResolvedValue({ imageResult: { ok: true, url: "https://fal/x.png" }, instruction: "[creative v2 · designed · chat]" });
  saveImageToAssets.mockReset().mockResolvedValue({ success: true, data: { id: "asset-9", url: "https://cdn/x.png" } });
});

describe("the owner's own finished image, redrawn (item 6)", () => {
  it("is drawn around the product, never with their ad as the product photo", async () => {
    const own = { ...v2Box, provided_image: { url: "https://own/ad.png", use: "drop_in" } };
    await regenerateV2({ ...args, box: own, redrawPicture: true });
    expect(renderV2Creative.mock.calls[0][0].productUrls).not.toContain("https://own/ad.png");
  });
  it("a photo to build around is the product", async () => {
    const seed = { ...v2Box, provided_image: { url: "https://own/photo.png", use: "seed" } };
    await regenerateV2({ ...args, box: seed, redrawPicture: true });
    expect(renderV2Creative.mock.calls[0][0].productUrls).toEqual(["https://own/photo.png"]);
  });
});

describe("the words on a redrawn picture, chosen before the writer (owner call 2026-11-19)", () => {
  it("keeps the current words, sets theirs, or none, and says so to the writer", () => {
    expect(wordsChoice({ overlayMode: "keep", current: "Done by 9" })).toEqual({ ask: null, words: "Done by 9", rewrite: false });
    expect(wordsChoice({ overlayMode: "new", overlayText: "50% off", current: "Done by 9" })).toEqual({ ask: 'The words on the new picture are exactly: "50% off".', words: "50% off", rewrite: false });
    expect(wordsChoice({ overlayMode: "none", current: "Done by 9" })).toEqual({ ask: "The new picture carries no words at all.", words: "", rewrite: false });
    expect(wordsChoice({ overlayMode: "new", current: "Done by 9" })).toEqual({ ask: null, words: null, rewrite: true });
  });
  it("an ad with no words on record gets the writer's", () => {
    expect(wordsChoice({ overlayMode: "keep", current: null })).toMatchObject({ words: null, rewrite: true });
  });
  it("reaches the writer, which sets them in the prompt the image model draws", async () => {
    writeAdIdeas.mockResolvedValueOnce({ object: { ads: [idea] }, faults: [] });
    await regenerateV2({ ...args, redrawPicture: true, overlayText: "50% off" });
    const prompt = writeAdIdeas.mock.calls.at(-1)[0].prompt;
    expect(prompt).toContain('The words on the new picture are exactly: "50% off".');
    expect(renderV2Creative.mock.calls.at(-1)[0].ad.hook).toBe("50% off");
  });
});

describe("the brief", () => {
  const current = currentAdLines({ argument: "Time saved", words: "Done by 9", picture: "A chat", headline: "H", primaryText: "P", description: "D" });
  it("names the parts, keeps the argument and the rest word for word, and sees the other ads", () => {
    const brief = reviseBrief({ current, parts: ["picture", "headline"], otherAds: ['- Price: "Half the cost"'] });
    expect(brief).toMatch(/wants the picture, the headline redone/);
    expect(brief).toMatch(/Keep what it argues/);
    expect(brief).toMatch(/word for word/);
    expect(brief).toMatch(/Half the cost/);
  });
  it("'you decide' is the writer's call and a new take, not a polish; what they said is followed", () => {
    expect(reviseBrief({ current, parts: ["picture"] })).toMatch(/clearly different take on the same argument/);
    expect(reviseBrief({ current, parts: ["headline"] })).toMatch(/write those parts a new way/);
    expect(reviseBrief({ current, parts: ["picture"], ownerSaid: true })).toMatch(/Do what they asked/);
  });
  it("an ad from before v2 is written up whole", () => {
    expect(reviseBrief({ current, parts: ["picture"], old: true })).toMatch(/Write it whole/);
  });
  it("lists the other ads, not this one", () => {
    expect(otherAdLines(creatives, 1)).toEqual(['- Price: "Half the cost"']);
  });
});

describe("regenerateV2", () => {
  it("returns only the copy fields asked for, from one writer call, with no drawing", async () => {
    const r = await regenerateV2({ ...args, fields: ["headline"], ownerAsked: "shorter headline" });
    expect(writeAdIdeas).toHaveBeenCalledTimes(1);
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/\[THE OWNER ASKED\][^\n]*shorter headline/);
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/Headline: Old headline/);
    expect(r.copyResult.values).toEqual({ headline: "New headline" });
    expect(r.mediaResult).toBeNull();
    expect(renderV2Creative).not.toHaveBeenCalled();
  });

  it("redraws on v2 with the words they kept, and saves it off the brand's photo shelf", async () => {
    const r = await regenerateV2({ ...args, redrawPicture: true, overlayMode: "keep" });
    expect(renderV2Creative.mock.calls[0][0].ad.hook).toBe("Done by 9");
    expect(saveImageToAssets.mock.calls[0][0].category).toBe("general");
    expect(r.mediaResult).toMatchObject({ mediaType: "image", assetId: "asset-9", overlay: { text: "Done by 9" }, words_carried: "Done by 9" });
    // The new picture rides with it, so the next regenerate starts from it (live test 2026-10-02).
    expect(r.mediaResult.angle.hook).toBe("Done by 9");
    expect(r.mediaResult.angle.design?.picture).toBeTruthy();
  });

  it("a reference dragged in now is read for the writer and seen by the drawing step (item 4)", async () => {
    readReference.mockReset().mockResolvedValue({ kind: "review card", layout: "l", look: "k", photo: null, shows: "s", words: ["Their line"] });
    const r = await regenerateV2({ ...args, redrawPicture: true, referenceUrl: "https://ref/ad.png", replicateExactly: true });
    expect(readReference.mock.calls[0][0]).toBe("https://ref/ad.png");
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/Build it exactly like this ad/);
    expect(renderV2Creative.mock.calls[0][0].reference).toEqual({ url: "https://ref/ad.png", mode: "exact" });
    expect(r.mediaResult.reference_used).toBe(true);
  });

  it("an ad built from a reference keeps following it on a redraw, and a copy-only redo reads nothing", async () => {
    readReference.mockReset().mockResolvedValue(null);
    const box = { ...v2Box, provided_image: { url: "https://ref/kept.png", use: "like_this" } };
    await regenerateV2({ ...args, box, redrawPicture: true });
    expect(renderV2Creative.mock.calls[0][0].reference).toEqual({ url: "https://ref/kept.png", mode: "like" });
    readReference.mockClear();
    await regenerateV2({ ...args, box, fields: ["headline"] });
    expect(readReference).not.toHaveBeenCalled();
  });

  it("passes on a fault still on the picture after its redraws", async () => {
    renderV2Creative.mockResolvedValue({ imageResult: { ok: true, url: "https://fal/x.png" }, instruction: "i", still: ['"Done by 9" runs outside its box'] });
    const r = await regenerateV2({ ...args, redrawPicture: true });
    expect(r.mediaResult.still_off).toEqual(['"Done by 9" runs outside its box']);
  });

  it("runs their own finished ad as the picture: nothing drawn, the writer only for what was asked", async () => {
    writeAdIdeas.mockClear(); renderV2Creative.mockClear();
    const r = await regenerateV2({ ...args, redrawPicture: true, ownAdUrl: "https://cdn/theirs.png" });
    expect(renderV2Creative).not.toHaveBeenCalled();
    expect(writeAdIdeas).not.toHaveBeenCalled();
    expect(saveImageToAssets.mock.calls.at(-1)[0].imageUrl).toBe("https://cdn/theirs.png");
    expect(r.mediaResult).toMatchObject({ own_ad: true, overlay: null, words_carried: null, assetId: "asset-9" });
    const withCopy = await regenerateV2({ ...args, redrawPicture: true, fields: ["headline"], newAngle: true, ownAdUrl: "https://cdn/theirs.png" });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/their own finished ad/);
    expect(withCopy.copyResult.values.headline).toBe("New headline");
    expect(withCopy.mediaResult.angle.label).toBe("Time saved");
  });

  it("an empty redraw says nothing changed", async () => {
    renderV2Creative.mockResolvedValue({ imageResult: { ok: false, error: "timed out" } });
    const r = await regenerateV2({ ...args, redrawPicture: true });
    expect(r.mediaResult.error).toBe("timed out");
    expect(saveImageToAssets).not.toHaveBeenCalled();
  });
});

describe("a redrawn picture that is the one it had", () => {
  const old = 'A clean phone card titled "This morning" with three short recommendation rows, each with an Approve / Deny toggle: "Pause ad set 2, cost per lead too high", "Raise budget on your top ad", "New creative ready to test".';
  it("is sent back", () => {
    const again = 'A clean designed phone screen titled "This morning" at the top. Below it, three short recommendation rows stacked, each with a small green Approve and grey Deny toggle on the right: "Pause ad set 2. Cost per lead too high.", "Raise budget on your top ad.", "New creative ready to test."';
    expect(samePicture(old, again)[0]).toMatch(/already has/);
  });
  it("a different take passes", () => {
    expect(samePicture(old, "A founder in a dim kitchen at 6am, coffee in hand, smiling at a phone that shows one approved change and the words done before breakfast.")).toEqual([]);
  });
});

describe("the entire ad, its angle included (owner call 2026-10-02)", () => {
  it("asks the writer for a new argument, and carries it to the ad on approval", async () => {
    const newIdea = { ...idea, argument: "No agency minimum", why: "They were turned away", on_image_words: "Too small for them" };
    writeAdIdeas.mockResolvedValue({ object: { buyer_read: "b", ads: [newIdea] }, firstFaults: [], faults: [] });
    const r = await regenerateV2({ ...args, fields: ["headline", "primary_text", "description"], redrawPicture: true, newAngle: true });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/entire ad redone, what it argues included/);
    expect(renderV2Creative.mock.calls[0][0].ad.hook).toBe("Too small for them");
    expect(r.mediaResult.angle).toMatchObject({ label: "No agency minimum", buyer_reason: "They were turned away", hook: "Too small for them" });
  });

  it("a part alone keeps the argument and the ad's angle name", async () => {
    const r = await regenerateV2({ ...args, redrawPicture: true });
    expect(writeAdIdeas.mock.calls[0][0].prompt).toMatch(/Keep what it argues/);
    expect(r.mediaResult.angle.label).toBe("Time saved");
  });

  it("hands a new argument the owner named, or a fresh ad for the kept one, to the writer", () => {
    expect(reviseBrief({ current: "x", parts: ["angle", "picture"], ownerSaid: true })).toMatch(/Do what they asked: argue what they named/);
    expect(reviseBrief({ current: "x", parts: ["angle", "picture"] })).toMatch(/neither this ad nor any of the campaign's other ads argue/);
  });
});
