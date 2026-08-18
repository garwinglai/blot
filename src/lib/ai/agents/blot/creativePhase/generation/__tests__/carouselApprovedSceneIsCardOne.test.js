/**
 * The approved picture that overrode the whole argument.
 *
 * ⚠️ THE REAL BUILD. Dogfooded 2026-08-17, immediately after the argument beats
 * shipped. Blot picked a real sequence — hook → problem → solution → close — and
 * the three cards still came back with BYTE-IDENTICAL image prompts. The beats
 * never reached the picture.
 *
 * `approvedScene` is the owner-approved image prompt (the issue #8 gate). It
 * short-circuits art direction completely — `approvedText ? {prompt} : await
 * artDirectAd(...)` — which is right for a single ad and wrong for N cards: every
 * card was handed the one approved scene, so every card rendered it.
 *
 * The approval is per AD and the owner is shown ONE picture, which Blot itself
 * describes accurately in chat: "here are the two hook cards I'd open each
 * carousel with... the remaining cards follow the argument from there." So the
 * approved scene belongs to card 1 and the rest art-direct to their beat.
 * Consent is not weakened: the card the owner saw is the card they get.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const generateOneCreative = vi.fn();
const saveImageToAssets = vi.fn();

vi.mock("../generateOneCreative", () => ({ generateOneCreative }));
vi.mock("@/services/assets/saveImageToAssets", () => ({ saveImageToAssets }));
vi.mock("../buildCreativeContext", () => ({ copyFromGeneratedAd: () => ({}) }));
vi.mock("@/lib/utils/dogfoodLog", () => ({ dogfoodLog: () => {} }));

const { generateCarouselCards } = await import("../generateCarouselCards");

const APPROVED = { scene: "A single campaign card on a deep violet ground", approved_at: "2026-08-17" };

beforeEach(() => {
  vi.clearAllMocks();
  generateOneCreative.mockResolvedValue({
    imageResult: { ok: true, url: "https://example.test/c.png" },
    generatedCopy: { headline: "h" },
    instruction: "prompt",
  });
  saveImageToAssets.mockImplementation(async ({ fileName }) => ({
    success: true, data: { id: `a-${fileName}`, url: "https://example.test/c.png" },
  }));
});

const baseArgs = {
  adIndex: 0,
  angle: { label: "Stop paying $3k/month", card_beats: ["hook", "problem", "solution", "close"] },
  approvedScene: APPROVED,
  directedHook: "$3k/month agency work, for $59.",
};

describe("the approved scene belongs to card one", () => {
  it("renders it on the first card only", async () => {
    await generateCarouselCards({ baseArgs, planId: "p", userId: "u", supabase: {} });
    const scenes = generateOneCreative.mock.calls.map(([a]) => a.approvedScene);
    expect(scenes[0]).toEqual(APPROVED);
    // ⚠️ THE BUG. Non-null here means every later card skips art direction and
    // re-renders the approved picture, which is what produced identical prompts.
    expect(scenes.slice(1).every((s) => s === null)).toBe(true);
  });

  it("still art-directs the later cards to their own beat", async () => {
    await generateCarouselCards({ baseArgs, planId: "p", userId: "u", supabase: {} });
    const later = generateOneCreative.mock.calls.slice(1);
    expect(later.every(([a]) => !!a.cardScene && !!a.cardArgument)).toBe(true);
    expect(new Set(later.map(([a]) => a.cardScene)).size).toBe(later.length);
  });

  it("leaves an ad with no approved scene entirely unaffected", async () => {
    await generateCarouselCards({
      baseArgs: { ...baseArgs, approvedScene: null }, planId: "p", userId: "u", supabase: {},
    });
    expect(generateOneCreative.mock.calls.every(([a]) => a.approvedScene === null)).toBe(true);
  });
});

describe("the card count follows the argument", () => {
  // Blot picked the beats knowing how many moves the ad needs. The caller's
  // default is a constant that knows nothing, and it was silently cutting a
  // four-beat argument to three cards.
  it("builds one card per beat Blot chose", async () => {
    const { cards } = await generateCarouselCards({ baseArgs, planId: "p", userId: "u", supabase: {} });
    expect(cards).toHaveLength(4);
  });

  it("lets an explicit count from the caller win", async () => {
    const { cards } = await generateCarouselCards({
      baseArgs, planId: "p", userId: "u", supabase: {}, cardCount: 2,
    });
    expect(cards).toHaveLength(2);
  });

  it("falls back to the default when Blot named no beats", async () => {
    const { cards } = await generateCarouselCards({
      baseArgs: { ...baseArgs, angle: { label: "x" } }, planId: "p", userId: "u", supabase: {},
    });
    expect(cards).toHaveLength(3);
  });
});
