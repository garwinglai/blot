/**
 * The owner's finished ad must not be regenerated because Blot felt like it.
 *
 * ⚠️⚠️ THE FAILURE, IN THE OWNER'S OWN WORDS. Dogfooded 2026-08-17 with a brief
 * that left nothing to interpret: "Run that image exactly as-is. Do not generate
 * a new image for it, do not recreate it, just use those exact pixels." Blot read
 * it correctly and said so in chat — "Ad 1. Speed/Simplicity (your finished ad,
 * drop-in) ... Image runs pixel-for-pixel unchanged" — then sent the build
 * use:"replicate", spent a generation, and handed back an image that looked
 * nothing like their file.
 *
 * The drop_in machinery was never broken. It simply was not called, and nothing
 * anywhere compared what Blot promised against what it asked the build to do.
 *
 * Prose could not close this. The guidance already said it plainly; the trouble is
 * that "exactly" reads as BOTH "don't touch my image" and "copy this layout". So
 * the destructive direction now needs evidence in the only currency that cannot be
 * faked: words the owner really typed.
 *
 * These tests are the mirror of the demote guard in buildCampaign.test.js, which
 * stops a raw screenshot being PUBLISHED as an ad. Together they cover both ways
 * of getting `use` wrong, and each is destructive in its own direction.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/lib/ads/creative/applyAssetMapping", () => ({ applyAssetMapping: vi.fn((a) => a) }));
vi.mock("@/lib/ai/agents/blot/simple/ownerQuote", async (orig) => orig());

import { ownerWords, ownerReallySaid, normalizeSaid } from "../ownerQuote";

const AD = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";

/** The gate as buildCampaign runs it, over one mapping. */
function gate({ history, mapping, adReady = new Set([AD]), videos = [] }) {
  const said = ownerWords(history);
  const out = [];
  for (const m of said ? mapping : []) {
    if (m.use === "drop_in") continue;
    if (!m.asset_id || !adReady.has(m.asset_id)) continue;
    if (m.asset_id && videos.includes(m.asset_id)) continue;
    if (ownerReallySaid(said, m.owner_said)) continue;
    out.push(m.asset_id);
  }
  return out;
}

const owner = (text) => [{ role: "user", content: text }];

beforeEach(() => vi.clearAllMocks());

describe("the exact conversation that failed", () => {
  const THE_BRIEF = "I attached a FINISHED ad of mine. Run that image exactly as-is for the "
    + "first ad. Do not generate a new image for it, do not recreate it, just use those exact "
    + "pixels and write the copy around it.";

  it("blocks the replicate that shipped", () => {
    expect(gate({
      history: owner(THE_BRIEF),
      mapping: [{ ad_index: 0, asset_id: AD, use: "replicate", owner_said: null }],
    })).toEqual([AD]);
  });

  // ⚠️ NO QUOTE CAN RESCUE IT, because the owner said the opposite. If a future
  // change lets the model talk its way past this, that is the bug returning.
  it("cannot be talked past with a quote the owner never typed", () => {
    expect(gate({
      history: owner(THE_BRIEF),
      mapping: [{
        ad_index: 0, asset_id: AD, use: "replicate",
        owner_said: "make me something in this style instead",
      }],
    })).toEqual([AD]);
  });

  it("lets the same build through once it is mapped drop_in", () => {
    expect(gate({
      history: owner(THE_BRIEF),
      mapping: [{ ad_index: 0, asset_id: AD, use: "drop_in", owner_said: null }],
    })).toEqual([]);
  });
});

describe("a real ask for a new image still gets through", () => {
  // The gate has to be satisfiable, or it just becomes an obstacle Blot routes
  // around — which is how the last guard in this file failed.
  it("allows regeneration when the owner's own words asked for it", () => {
    expect(gate({
      history: owner("Here's my old ad. Make one like this for the new product."),
      mapping: [{
        ad_index: 0, asset_id: AD, use: "like_this",
        owner_said: "Make one like this for the new product",
      }],
    })).toEqual([]);
  });

  it("matches across punctuation and casing, since quoting style is not consent", () => {
    expect(gate({
      history: owner("copy this ad, exactly the same layout, with my product"),
      mapping: [{
        ad_index: 0, asset_id: AD, use: "replicate",
        owner_said: "Copy this ad — exactly the same layout!",
      }],
    })).toEqual([]);
  });
});

/**
 * ⚠️⚠️ THE HOLE, WRITTEN DOWN ON PURPOSE.
 *
 * Everything above can read as though this gate is airtight. It is not, and a
 * live run proved it while the gate was deployed: a finished ad was regenerated
 * anyway, two images made for a two-ad campaign, on a brief that said "do not
 * recreate it".
 *
 * The reason is here. The check asks "did they type these words", never "did they
 * type them about THIS image" — and a multi-ad brief is full of real sentences
 * that authorize nothing about ad 1. This test asserts the CURRENT behaviour so
 * nobody discovers the limit from a wrong ad, and so anyone who later builds the
 * relevance read (an LLM judgment, weighed and deliberately deferred) finds the
 * exact case to flip.
 *
 * If this test starts failing because the quote is now rejected, that is the hole
 * being closed. Update it; do not restore it.
 */
describe("what this gate CANNOT do", () => {
  it("accepts a real quote that was never about this image", () => {
    const brief = "Run that image exactly as-is for ad 1. Do not recreate it. Generate ad 2 fresh.";
    expect(gate({
      history: owner(brief),
      mapping: [{
        ad_index: 0, asset_id: AD, use: "replicate",
        // Verbatim from the owner — and about the OTHER ad entirely.
        owner_said: "Generate ad 2 fresh",
      }],
    })).toEqual([]);
  });
});

describe("what the gate deliberately leaves alone", () => {
  it("ignores images the vision pass never called finished ads", () => {
    expect(gate({
      history: owner("use my product photo as the base"),
      mapping: [{ ad_index: 0, asset_id: AD, use: "seed", owner_said: null }],
      adReady: new Set(),
    })).toEqual([]);
  });

  // No image model recreates a clip, so a video is drop_in by nature and never
  // reaches this decision.
  it("ignores videos", () => {
    expect(gate({
      history: owner("run this"),
      mapping: [{ ad_index: 0, asset_id: AD, use: "replicate", owner_said: null }],
      videos: [AD],
    })).toEqual([]);
  });

  // ⚠️ A CHECK THAT CANNOT RUN MUST NOT REFUSE EVERY BUILD. With nothing the owner
  // typed, there is no way to tell an authorized regeneration from the failure
  // above, and blocking here would break builds rather than protect anyone.
  it("fails open when there is no owner history at all", () => {
    expect(gate({
      history: [],
      mapping: [{ ad_index: 0, asset_id: AD, use: "replicate", owner_said: null }],
    })).toEqual([]);
  });
});

describe("ownerReallySaid", () => {
  // ⚠️ THE FLOOR IS LOAD-BEARING. Without it "ok" matches half of any conversation
  // and the gate is decorative.
  it("refuses a scrap too short to mean anything", () => {
    const said = normalizeSaid("ok go ahead and build it however you want");
    expect(ownerReallySaid(said, "ok")).toBe(false);
    expect(ownerReallySaid(said, "go ahead")).toBe(true);
  });

  it("refuses an empty or missing quote", () => {
    const said = normalizeSaid("some words the owner typed");
    for (const q of ["", "   ", null, undefined]) {
      expect(ownerReallySaid(said, q)).toBe(false);
    }
  });

  // The model quoting ITSELF is the exact move this was built to stop, so
  // assistant turns never enter the haystack.
  it("does not count words only the assistant said", () => {
    const history = [
      { role: "user", content: "run my image as-is" },
      { role: "assistant", content: "I will regenerate this in your brand style instead" },
    ];
    expect(ownerReallySaid(ownerWords(history), "regenerate this in your brand style")).toBe(false);
  });
});
