/**
 * The campaign build writes every ad before it draws it (migration item 6, 2026-10-05). A box with
 * no v2 idea used to draw on the old art director; now it is written by the one writer first, and
 * one the writer could not write fails and stays open.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

let draft = [];
const progress = [];
const generateOneCreative = vi.fn();
const writeOpenBoxes = vi.fn();
vi.mock("../generateOneCreative", () => ({ generateOneCreative: (...a) => generateOneCreative(...a) }));
vi.mock("../writeOpenBoxes", async (orig) => ({ ...(await orig()), writeOpenBoxes: (...a) => writeOpenBoxes(...a) }));
vi.mock("../../tools/sharedHelpers", () => ({
  loadDraft: async () => ({ creatives: structuredClone(draft), locked_state: {} }),
  updateDraft: async (_s, _u, _p, mutate) => { const r = mutate(structuredClone(draft)); if (r) draft = r.creatives; return draft; },
  patchPhaseState: async (_s, _u, _p, patch) => { if (patch.generation_progress) progress.push(patch.generation_progress); },
  readPhaseStateOnly: async () => ({ phase: {} }),
}));
vi.mock("@/services/assets/resolveAssetUrls", () => ({ resolveAssetUrls: async () => ({}) }));
vi.mock("@/lib/brand/buildBrandKit", () => ({ buildBrandKit: async () => ({}) }));
vi.mock("@/lib/brand/refreshStalePages", () => ({ refreshStaleBrandPages: async () => {} }));
vi.mock("../../buildCreativePhaseContext", () => ({ buildCreativePhaseContext: async () => ({}) }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets: async () => ({ success: true, data: { id: "asset-1" } }) }));
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: async () => {} }));
vi.mock("@/lib/billing/usageContext", () => ({ runWithUsageMeter: (_s, fn) => fn() }));

const { buildCohortCreatives } = await import("../buildCohortCreatives");

const design = { picture: "A receipt torn in half", image_prompt: "A receipt torn in half on a counter.", format: "f" };
const run = () => buildCohortCreatives({ ctx: {}, supabase: {}, userId: "u", planId: "11111111-2222", plan: { id: "p", plan_data: {} } });

beforeEach(() => {
  generateOneCreative.mockReset().mockResolvedValue({ imageResult: { ok: true, url: "https://fal/x.png" }, generatedCopy: { cta: "SHOP_NOW" }, instruction: "i" });
  writeOpenBoxes.mockReset();
});

describe("the build writes before it draws", () => {
  it("writes an ad with no v2 idea, then draws what was written", async () => {
    draft = [{ ad_index: 0, angle: { label: "Free returns", hook: "Send it back." } }];
    writeOpenBoxes.mockImplementation(async () => [{ ad_index: 0, angle: { label: "Free returns", hook: "Send it back.", design } }]);
    await run();
    expect(writeOpenBoxes).toHaveBeenCalledTimes(1);
    expect(writeOpenBoxes.mock.calls[0][1].boxes.map((b) => b.ad_index)).toEqual([0]);
    expect(generateOneCreative.mock.calls[0][0].angle.design).toEqual(design);
  });

  it("leaves an ad the writer could not write open, and draws nothing for it", async () => {
    draft = [{ ad_index: 0, angle: { label: "Free returns", hook: "Send it back." } }];
    writeOpenBoxes.mockImplementation(async () => draft);
    const out = await run();
    expect(generateOneCreative).not.toHaveBeenCalled();
    expect(out.failedAds).toEqual([expect.objectContaining({ ad_index: 0, reason: "ad_not_written" })]);
  });

  it("does not write an ad that is already written, or the owner's own finished image", async () => {
    draft = [{ ad_index: 0, angle: { label: "Half", hook: "Half.", design } }, { ad_index: 1, provided_image: { url: "https://own/ad.png", use: "drop_in" } }];
    await run();
    expect(writeOpenBoxes).not.toHaveBeenCalled();
    expect(generateOneCreative).toHaveBeenCalledTimes(2);
    expect(generateOneCreative.mock.calls.find(([a]) => a.adIndex === 1)[0].useImageAsIs).toBe(true);
  });
});

describe("the progress count (one-ad build read 10 of 11)", () => {
  it("counts only the ads this build is for", async () => {
    progress.length = 0;
    const built = (i) => ({ ad_index: i, angle: { label: `A${i}`, hook: "h", design }, asset_id: "a", cta: "SHOP_NOW", landing_url: "https://x.co", copy: { primary_texts: [{ text: "p" }], headlines: [{ text: "h" }] } });
    draft = [built(0), built(1), { ad_index: 2, angle: { label: "New", hook: "n", design }, landing_url: "https://x.co" }];
    await buildCohortCreatives({ ctx: {}, supabase: {}, userId: "u", planId: "11111111-2222", plan: { id: "p", plan_data: {} }, onlyAdIndexes: [2] });
    expect(progress.at(-1)).toMatchObject({ total: 1 });
  });
});
