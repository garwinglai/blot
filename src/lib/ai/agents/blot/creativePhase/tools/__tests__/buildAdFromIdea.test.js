/**
 * Item 3 of the v2 migration: an ad added to a draft is built from the angle Blot and the owner
 * settled in chat (one angle engine, 2026-10-30). The ad writer writes it into the box, and the
 * background build is started for that ad only.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const draft = { creatives: [], locked: {} };
const patches = [];
const writeChatIdeas = vi.fn();

vi.mock("../sharedHelpers", () => ({
  verifyPlan: async (_s, _u, planId) => (planId === "plan1" ? { ok: true, plan: { id: "plan1", plan_data: {} } } : { ok: false, error: "plan_not_found" }),
  loadDraft: async () => ({ creatives: draft.creatives, locked_state: draft.locked }),
  updateDraft: async (_s, _u, _p, mutate) => { draft.creatives = (await mutate(draft.creatives)).creatives; return draft.creatives; },
  patchPhaseState: async (_s, _u, _p, patch) => { patches.push(patch); },
}));
vi.mock("@/lib/ai/agents/blot/imageTools/makeChatAds", () => ({ writeChatIdeas: (...a) => writeChatIdeas(...a) }));
vi.mock("@/lib/ai/agents/blot/imageTools/imageProgress", () => ({ startImageProgress: () => ({ finish: () => {}, clear: () => {} }) }));
const readReference = vi.fn(async () => ({ kind: "review card", words: [] }));
vi.mock("@/lib/ads/creative/v2/reference/readReference", () => ({ readReference: (...a) => readReference(...a) }));
vi.mock("@/lib/billing/credits", () => ({ meterFor: () => null }));

const { createBuildAdFromIdeaTool } = await import("../buildAdFromIdea");
const { targetAdIndex } = await import("../draftAdScope");
const { withIdea } = await import("@/lib/ads/creative/v2/ideaToBox");
const { isV2 } = await import("@/lib/ads/creative/v2/flag");

const idea = (argument, over = {}) => ({
  who: "solo founder", feel: "stretched", awareness: "problem_aware", argument, why: "They want a call.", format: "chat demo",
  why_it_stops: "It answers their question.", picture: `A founder reads: ${argument}.`, on_image_words: "", render: "designed", photo: null,
  headline: `${argument}, today`, primary_text: "Ask and get a plain answer.", description: "Free for 7 days", cta: "SIGN_UP",
  kind: "chat_demo", hook_type: "question", offer: "none", ...over,
});
const built = (i) => ({ ad_index: i, ad_set_index: 0, angle: { label: "Done" }, asset_id: "a1", cta: "SHOP_NOW", copy: { primary_texts: [{ text: "p" }], headlines: [{ text: "h" }] } });
const run = (input, ctx = {}) => createBuildAdFromIdeaTool({ supabase: {}, userId: "u1", creativePhasePlanId: "plan1", ...ctx }).execute(input).then(JSON.parse);

beforeEach(() => {
  draft.creatives = [built(0), built(1), { ad_index: 2, ad_set_index: 0, status: "empty" }];
  patches.length = 0;
  writeChatIdeas.mockReset().mockResolvedValue({ ideas: [idea("Blot's own")] });
});

describe("build_ad_from_idea", () => {
  it("writes the chosen angle into the ad and starts a build for that ad only", async () => {
    writeChatIdeas.mockResolvedValue({ ideas: [idea("No retainer")] });
    const out = await run({ angle: "No retainer: the owner turned away by agencies", owner_said: "the no retainer one" });
    expect(out).toMatchObject({ ok: true, building: "Ad 3", argues: "No retainer" });
    expect(writeChatIdeas.mock.calls[0][1]).toMatchObject({ kind: "chat", count: 1, angles: ["No retainer: the owner turned away by agencies"], ownerSaid: "the no retainer one" });
    expect(Array.isArray(writeChatIdeas.mock.calls[0][1].alreadyMade)).toBe(true);
    expect(isV2(draft.creatives[2].angle)).toBe(true);
    expect(draft.creatives[2].agreed_copy.headline).toBe("No retainer, today");
    expect(patches[0]).toMatchObject({ status: "generating", generation_only_ad_indexes: [2], canceled_at: null, generation_progress: { total: 1, completed: 0 } });
  });

  it("labels the ad with its short name, not the writer's sentence (2026-10-30)", async () => {
    await run({ angle: "Founders turned away by agencies who still want expert campaigns", name: "Agency rejects" });
    expect(draft.creatives[2].angle.label).toBe("Agency rejects");
  });

  it("carries a picture agreed in chat after what the owner said", async () => {
    await run({ angle: "Straight answers", owner_said: "yes, that one", picture: "a phone on a desk with \"Ask anything\"" });
    expect(writeChatIdeas.mock.calls[0][1].ownerSaid).toBe('yes, that one. Agreed about the picture: a phone on a desk with "Ask anything"');
  });

  it("never lets the writer pick the angle: no angle, no build", async () => {
    const out = await run({ owner_said: "you pick" });
    expect(out.error).toBe("needs_angle");
    expect(writeChatIdeas).not.toHaveBeenCalled();
    expect(patches).toHaveLength(0);
  });

  it("says when every ad is built, and when there is no draft", async () => {
    draft.creatives = [built(0)];
    expect((await run({ ad_index: 0 })).error).toBe("no_open_ad");
    expect((await run({})).error).toBe("no_open_ad");
    expect((await run({}, { creativePhasePlanId: null })).error).toBe("no_draft_in_scope");
  });
});

describe("which ad", () => {
  const boxes = [built(0), { ad_index: 1, status: "empty" }, { ad_index: 2, status: "empty" }];
  it("takes the one named, else the open one, else the first unbuilt; never a finished one", () => {
    expect(targetAdIndex(boxes, { adIndex: 2 })).toBe(2);
    expect(targetAdIndex(boxes, { adIndex: 0 })).toBe(null);
    expect(targetAdIndex(boxes, { activeAdIndex: 2 })).toBe(2);
    expect(targetAdIndex(boxes, { activeAdIndex: 0 })).toBe(1);
  });

  it("an idea in a box is the angle the v2 build draws and the copy it binds", () => {
    const box = withIdea({ ad_index: 1, status: "empty" }, idea("Straight answers"));
    expect(box.angle).toMatchObject({ label: "Straight answers", buyer_reason: "They want a call." });
    expect(box.agreed_copy).toMatchObject({ headline: "Straight answers, today", cta: "SIGN_UP" });
  });
});

describe("an image in their answer (owner call 2026-10-03)", () => {
  const manifest = [{ name: "their-ad.png", url: "https://cdn/their-ad.png" }, { name: "liked.jpg", url: "https://cdn/liked.jpg" }];

  it("runs their own finished ad as it is, with the ad written around it", async () => {
    const out = await run({ own_ad_image_name: "their-ad.png" }, { imageManifest: manifest });
    expect(out.ok).toBe(true);
    expect(draft.creatives[2].provided_image).toEqual({ url: "https://cdn/their-ad.png", use: "drop_in", ad_ready: true });
    expect(writeChatIdeas.mock.calls[0][1].ownerSaid).toMatch(/their own finished ad/);
  });

  it("builds from an image they like, read for the writer and kept for the drawing", async () => {
    await run({ reference_image_name: "liked.jpg", reference_mode: "exact" }, { imageManifest: manifest });
    expect(draft.creatives[2].provided_image).toEqual({ url: "https://cdn/liked.jpg", use: "replicate" });
    expect(writeChatIdeas.mock.calls[0][1].reference).toMatchObject({ url: "https://cdn/liked.jpg", mode: "exact", read: { kind: "review card" } });
  });

  it("names the images it has when the name is not one of them, and builds nothing", async () => {
    const out = await run({ own_ad_image_name: "nope.png" }, { imageManifest: manifest });
    expect(out).toMatchObject({ error: "image_not_found", images_available: ["their-ad.png", "liked.jpg"] });
    expect(patches).toHaveLength(0);
  });
});

describe("a new draft ad built as a carousel (switch on, campaign drafts only)", () => {
  it("is written as a carousel, from the chosen angle", async () => {
    vi.resetModules();
    vi.stubEnv("CAROUSEL_ADS_ENABLED", "true");
    const { createBuildAdFromIdeaTool: withSwitch } = await import("../buildAdFromIdea");
    const tool = withSwitch({ supabase: {}, userId: "u1", creativePhasePlanId: "plan1" });
    expect(tool.inputSchema.shape.carousel).toBeTruthy();
    await tool.execute({ angle: "Straight answers", carousel: true });
    expect(writeChatIdeas.mock.calls.at(-1)[1]).toMatchObject({ carousel: true, angles: ["Straight answers"] });
    vi.unstubAllEnvs();
    vi.resetModules();
  });
});

describe("another take on an ad the campaign has (2026-10-05)", () => {
  it("keeps that ad's argument, out of the already-made list, with its words and picture held apart", async () => {
    vi.unstubAllEnvs(); vi.resetModules();
    const { createBuildAdFromIdeaTool: fresh } = await import("../buildAdFromIdea");
    draft.creatives = [{ ...built(0), angle: { label: "Done", hook: "Done by 9", design: { picture: "A chat at 9am" } } }, { ...built(1), angle: { label: "Done", hook: "Finished overnight", design: { picture: "A laptop at dawn" } } }, { ad_index: 2, ad_set_index: 0, status: "empty" }];
    await fresh({ supabase: {}, userId: "u1", creativePhasePlanId: "plan1" }).execute({ new_take_on_ad: 1 });
    const args = writeChatIdeas.mock.calls.at(-1)[1];
    expect(args.ownerSaid).toMatch(/A new take on Ad 1, which argues "Done"/);
    // Both ads arguing it are set aside from the repeat check, and both are held apart.
    expect(args.alreadyMade.some((l) => l.includes("Done"))).toBe(false);
    expect(args.newTakeOf).toEqual([{ words: "Done by 9", picture: "A chat at 9am" }, { words: "Finished overnight", picture: "A laptop at dawn" }]);
  });
});
