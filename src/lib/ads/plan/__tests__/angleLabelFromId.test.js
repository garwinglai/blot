/**
 * Ad names that leave Blot must be words, not internal ids.
 *
 * ⚠️ THE REAL NAME THIS LOCKS OUT. A live push on 2026-08-17 created a Meta ad
 * called "3,000 free credits. No agency fees. — agency_level_output_at_a_fraction_
 * of_the_price". The owner reads that in Ads Manager, beside campaigns they named
 * themselves. naming.js has said "plain words, no codes" since 2026-07-15; the
 * push was the one writer that never got the message, because it only ever sees
 * the slug.
 */

import { describe, it, expect } from "vitest";
import { angleLabelFromId } from "../naming";

describe("angleLabelFromId", () => {
  it("turns the exact slug that shipped into readable words", () => {
    expect(angleLabelFromId("agency_level_output_at_a_fraction_of_the_price"))
      .toBe("Agency level output at a fraction of the price");
  });

  it("handles hyphens and stray whitespace the same way", () => {
    expect(angleLabelFromId("  still-managing__meta   ads_manually  "))
      .toBe("Still managing meta ads manually");
  });

  it("gives back nothing for nothing, so callers can fall back", () => {
    expect(angleLabelFromId("")).toBe("");
    expect(angleLabelFromId(null)).toBe("");
    expect(angleLabelFromId(undefined)).toBe("");
  });

  // ⚠️ NEVER CUT MID-WORD. Ads Manager truncates on its own; a name that arrives
  // already broken ("...at a fracti") reads as corruption rather than brevity.
  it("caps long slugs on a word boundary", () => {
    const out = angleLabelFromId("a".repeat(10) + "_" + "b".repeat(80), { maxLength: 30 });
    expect(out.length).toBeLessThanOrEqual(30);
    expect(out.endsWith(" ")).toBe(false);
  });

  it("keeps a whole-word cut rather than a ragged tail", () => {
    const out = angleLabelFromId("your_campaigns_built_and_optimized_by_ai_start_to_finish", { maxLength: 30 });
    expect(out).toBe("Your campaigns built and");
  });

  // A single long token has no boundary to cut on — a hard cut is the only
  // option, and it must still respect the cap.
  it("hard-cuts a single unbroken token", () => {
    const out = angleLabelFromId("x".repeat(120), { maxLength: 25 });
    expect(out).toHaveLength(25);
  });
});
