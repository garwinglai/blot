/**
 * What a video costs us, and therefore what it costs the user.
 *
 * ⚠️ THIS FILE EXISTS BECAUSE WE SOLD CLIPS AT A TENTH OF COST. The reference-to-video path
 * runs under op "reference_reel", and DEFAULT_GEN_COST_BY_OP was an exact-match map keyed on
 * "reel" and "video" — so it matched neither and fell through to the IMAGE default of $0.05
 * against a real cost of $0.56. Every campaign video was an 11x undercharge, silently, with
 * one warning line in a log nobody reads.
 *
 * Prices verified against Fal's own pricing page 2026-08-12: $0.112/s, so $0.56 at 5s and
 * $1.12 at 10s, linear, with no resolution tier.
 */

import { describe, it, expect } from "vitest";
import {
  costUsdForGeneration, creditsForGeneration, GEN_COSTS_USD, GEN_COST_SCALING, CREDITS_PER_USD,
} from "../creditConfig";

const REF = "fal-ai/kling-video/o1/reference-to-video";

describe("reference-to-video, the clip the campaign path builds", () => {
  it("costs what Fal charges for 5 seconds", () => {
    expect(costUsdForGeneration(REF, { op: "reference_reel", durationSec: 5 })).toBeCloseTo(0.56, 5);
  });

  it("doubles at 10 seconds, because it is billed per second", () => {
    expect(costUsdForGeneration(REF, { op: "reference_reel", durationSec: 10 })).toBeCloseTo(1.12, 5);
  });

  it("bills 560 credits for a 5s clip", () => {
    expect(creditsForGeneration(REF, { op: "reference_reel", durationSec: 5 })).toBe(560);
  });

  // The bug in one assertion: the old fallback would have returned 0.05 here.
  it("never bills the image default", () => {
    const cost = costUsdForGeneration(REF, { op: "reference_reel", durationSec: 5 });
    expect(cost).toBeGreaterThan(0.5);
  });

  it("prices at the 5s baseline when duration cannot be parsed, not at zero", () => {
    expect(costUsdForGeneration(REF, { op: "reference_reel" })).toBeCloseTo(0.56, 5);
  });
});

/**
 * ⚠️ THE FALLBACK IS A PATTERN NOW, so the next op name added cannot repeat this. Guessing
 * high is deliberate: an overcharge is visible and refundable, an undercharge is neither.
 */
describe("an unpriced slug", () => {
  const cases = ["reference_reel", "reel", "video", "ugc_clip", "product_motion", "lipsync", "avatar_video"];
  for (const op of cases) {
    it(`bills the video default for op "${op}"`, () => {
      expect(costUsdForGeneration("fal-ai/not-in-the-table", { op })).toBe(2.0);
    });
  }

  it("bills the image default for an image op", () => {
    expect(costUsdForGeneration("fal-ai/not-in-the-table", { op: "image_edit" })).toBe(0.15);
  });

  /**
   * The image default is DERIVED from the priciest image we price, because an unpriced image
   * slug is reachable today: NANOBANANA_EDIT_SLUG is built from IMAGE_NANOBANANA_TIER, so
   * flipping that env to "2" yields "fal-ai/nano-banana-2/edit", which is not in the table.
   * A flat $0.05 was BELOW the $0.15 pro tier, so that flip would have undercharged.
   */
  it("is at least as much as the most expensive image we actually pay for", () => {
    const imagePrices = Object.entries(GEN_COSTS_USD)
      .filter(([slug]) => !GEN_COST_SCALING[slug])
      .map(([, usd]) => usd);
    expect(costUsdForGeneration("fal-ai/unknown", { op: "image_edit" })).toBe(Math.max(...imagePrices));
  });

  it("covers the tier-2 edit slug that an env flip can produce", () => {
    expect(costUsdForGeneration("fal-ai/nano-banana-2/edit", { op: "image_edit" })).toBeGreaterThanOrEqual(0.15);
  });
});

/**
 * The plans have to survive a user who spends every credit on the most expensive thing we
 * make. They do — because credits are DERIVED from COGS, so an accurate price makes video
 * consume credits faster rather than eating margin.
 */
describe("margin holds on every plan", () => {
  // rev/month, credits/month. Semi-annual divides its total by six.
  const plans = [
    ["light monthly", 59, 13000],
    ["light semi-annual", 299 / 6, 13000],
    ["pro monthly", 119, 36000],
    ["pro semi-annual", 599 / 6, 36000],
  ];

  for (const [name, revPerMonth, credits] of plans) {
    it(`${name} still makes money if every credit becomes a video`, () => {
      const clips = credits / creditsForGeneration(REF, { op: "reference_reel", durationSec: 5 });
      const ourCost = clips * 0.56;
      expect(ourCost).toBeLessThan(revPerMonth);
    });
  }

  it("a credit is worth a tenth of a cent of our cost, which is what makes the above true", () => {
    expect(CREDITS_PER_USD).toBe(1000);
  });
});
