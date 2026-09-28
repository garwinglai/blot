/**
 * THE PAYOFF (issue #8): what the owner approved is what gets rendered.
 *
 * Everything else in this change is scaffolding for this one property. If
 * generateOneCreative re-runs the art director when a box already carries an
 * approved scene, the owner's decision is silently discarded and the ad still comes
 * back looking plausible — which is the worst possible failure, because nobody can
 * tell by looking.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const editImage = vi.fn(async () => ({ ok: true, url: "https://cdn/out.png", width: 1024, height: 1024 }));
const generateImage = vi.fn(async () => ({ ok: true, url: "https://cdn/t2i.png", width: 1024, height: 1024 }));
const removeBackground = vi.fn(async () => "https://cdn/cutout.png");
vi.mock("@/services/fal", () => ({
  editImage: (...a) => editImage(...a),
  generateImage: (...a) => generateImage(...a),
  removeBackground: (...a) => removeBackground(...a),
}));

const artDirectAd = vi.fn(async () => ({ prompt: "A SCENE THE ART DIRECTOR INVENTED", summary: null }));
vi.mock("../artDirectAd", () => ({ artDirectAd: (...a) => artDirectAd(...a) }));

// A frame that passes, unless a test says otherwise: the redraw has its own tests below.
const pictureFaults = vi.fn(() => []);
vi.mock("@/lib/ads/campaignFlow/angles/pictureFaults", () => ({
  pictureFaults: (...a) => pictureFaults(...a),
  termsFromCreativeCtx: () => new Set(),
}));

const buildAdInstruction = vi.fn(() => "A TEMPLATE INSTRUCTION");
vi.mock("@/lib/ads/creative/buildAdInstruction", () => ({
  buildAdInstruction: (...a) => buildAdInstruction(...a),
}));

vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: vi.fn(async () => null), // productless: the SaaS case
}));
vi.mock("../generateSingleAd", () => ({
  generateSingleAd: vi.fn(async () => ({ primary_text: "x", headline: "y", cta: "SIGN_UP" })),
}));
vi.mock("@/lib/brand/buildBrandKit", () => ({ buildBrandKit: vi.fn(async () => ({})) }));
vi.mock("../../buildCreativePhaseContext", () => ({
  buildCreativePhaseContext: vi.fn(async () => ({
    business: { name: "Blot", industry: "Technology & SaaS" },
    product: { title: "Blot subscription", description: "A chat-based AI agent" },
  })),
}));
vi.mock("@/lib/billing/credits", () => ({ meterFor: vi.fn(() => null) }));
vi.mock("@/lib/billing/usageContext", () => ({ runWithUsageMeter: vi.fn((_m, fn) => fn()) }));
vi.mock("@/lib/utils/eventLog", () => ({ logEvent: vi.fn(async () => {}) }));
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({
  resolveBrandLogoUrl: vi.fn(async () => null),
}));

const { generateOneCreative } = await import("../generateOneCreative");

const APPROVED = "A close crop of the Blot chat panel, one card reading \"Ads paid for themselves\", warm side light.";

const run = (over = {}) =>
  generateOneCreative({
    ctx: { imageModel: "nanobanana" },
    supabase: {},
    userId: "u1",
    plan: { plan_data: {} },
    angle: { label: "Automation", hook: "Ads that run themselves" },
    adIndex: 0,
    productImageUrls: [],
    directedOverlayText: "Hours back. Every week.",
    ...over,
  });

beforeEach(() => {
  vi.clearAllMocks();
  editImage.mockResolvedValue({ ok: true, url: "https://cdn/out.png", width: 1024, height: 1024 });
  generateImage.mockResolvedValue({ ok: true, url: "https://cdn/t2i.png", width: 1024, height: 1024 });
  artDirectAd.mockResolvedValue({ prompt: "A SCENE THE ART DIRECTOR INVENTED", summary: null });
  pictureFaults.mockReturnValue([]);
});

/**
 * ⚠️ ONE REDRAW FOR A FRAME THAT DOES NOT WORK ON A STRANGER, moved here from the chat-side
 * drafting pass that no longer exists. Told what was wrong, kept only when it is better.
 */
describe("a frame whose words fail a stranger", () => {
  it("is redrawn once with its faults, and the better one kept", async () => {
    artDirectAd
      .mockResolvedValueOnce({ prompt: "FIRST", summary: "a status panel" })
      .mockResolvedValueOnce({ prompt: "SECOND", summary: "a founder at a desk" });
    pictureFaults.mockImplementation(({ prompt }) => (prompt === "FIRST" ? ['"ROAS" is trade jargon the reader would not use'] : []));
    await run();
    expect(artDirectAd).toHaveBeenCalledTimes(2);
    expect(artDirectAd.mock.calls[1][0]).toMatchObject({ replacingDirection: "a status panel", replacingFaults: ['"ROAS" is trade jargon the reader would not use'] });
    expect(generateImage.mock.calls[0][0].instruction).toBe("SECOND");
  });

  it("keeps the first when the redraw is no better", async () => {
    artDirectAd
      .mockResolvedValueOnce({ prompt: "FIRST", summary: null })
      .mockResolvedValueOnce({ prompt: "SECOND", summary: null });
    pictureFaults.mockReturnValue(["every word in the frame was a question"]);
    await run();
    expect(generateImage.mock.calls[0][0].instruction).toBe("FIRST");
  });

  it("never redraws a scene the owner approved", async () => {
    pictureFaults.mockReturnValue(["anything"]);
    await run({ approvedScene: { scene: APPROVED, angle_hash: "abc", approved_at: "t", source: "blot" } });
    expect(artDirectAd).not.toHaveBeenCalled();
  });
});

describe("with an approved scene on the box", () => {
  const approvedScene = { scene: APPROVED, angle_hash: "abc", approved_at: "2026-08-11T00:00:00Z", source: "blot" };

  it("sends the owner's text to the image model VERBATIM", async () => {
    await run({ approvedScene });
    expect(generateImage).toHaveBeenCalledTimes(1);
    expect(generateImage.mock.calls[0][0].instruction).toBe(APPROVED);
  });

  it("does NOT call the art director — re-drafting would discard the approval", async () => {
    await run({ approvedScene });
    expect(artDirectAd).not.toHaveBeenCalled();
  });

  it("does not fall back to the template either", async () => {
    await run({ approvedScene });
    expect(buildAdInstruction).not.toHaveBeenCalled();
  });

  it("returns the approved text as the recorded instruction", async () => {
    // Persisted onto the asset, so the owner can read back exactly what ran.
    const out = await run({ approvedScene });
    expect(out.instruction).toBe(APPROVED);
  });

  it("still writes the ad copy", async () => {
    // The gate is about the PICTURE. Copy generation is untouched.
    const out = await run({ approvedScene });
    expect(out.generatedCopy).toEqual({ primary_text: "x", headline: "y", cta: "SIGN_UP" });
  });

  it("ignores an approved_scene with no text and art-directs instead", async () => {
    // Defensive: a malformed row must not produce an empty prompt, which
    // renderCreative would reject anyway.
    await run({ approvedScene: { scene: "   ", approved_at: "2026-08-11T00:00:00Z" } });
    expect(artDirectAd).toHaveBeenCalledTimes(1);
  });
});

describe("without an approved scene", () => {
  it("art-directs as before, so the chat and refresh paths are unaffected", async () => {
    await run();
    expect(artDirectAd).toHaveBeenCalledTimes(1);
    expect(generateImage.mock.calls[0][0].instruction).toBe("A SCENE THE ART DIRECTOR INVENTED");
  });

  it("still falls back to the template when the art director fails", async () => {
    artDirectAd.mockResolvedValue(null);
    await run();
    expect(buildAdInstruction).toHaveBeenCalledTimes(1);
    expect(generateImage.mock.calls[0][0].instruction).toContain("A TEMPLATE INSTRUCTION");
  });

  // ⚠️ AND IT CARRIES THE BRAND, which the template itself knows nothing about.
  // buildAdInstruction takes no brand argument — no palette, no logo instruction,
  // no advertiser's-own rule — while the logo IMAGE is still attached downstream.
  // Handed a logo and told nothing about it, the model draws its own. Dogfooded
  // 2026-08-17: a Blot card whose art director failed came back in navy and red
  // instead of violet and coral, wearing a fabricated BLOT wordmark rendered
  // twice, captioned "The simple future of e-commerce" — about a Meta ads tool.
  // The three cards beside it were fine, because their art director calls
  // succeeded, which is exactly why this went unseen for so long.
  it("carries the advertiser's own identity into the fallback", async () => {
    artDirectAd.mockResolvedValue(null);
    await run();
    const { instruction } = generateImage.mock.calls[0][0];
    expect(instruction).toMatch(/advertiser's own/i);
  });
});
