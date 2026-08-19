/**
 * Integration test: generated ad shape → cohort_drafts row → bridge output.
 *
 * Verifies end-to-end that copy produced by the new per-ad generator passes
 * through the existing bridge (creative_cohort_drafts → creative_experiments
 * + generated_ads) without losing fields or failing validation. This is the
 * round-trip Meta push depends on.
 */

import { describe, it, expect } from "vitest";
import { singleAdCreativeSchema } from "../generation/singleAdSchema";
import {
  applyRowUpdate, makeBlankCreative, reconcileStatuses, deriveStatus,
} from "@/lib/ads/cohortDraft/cohortDraftShape";
import { bridgeCohortToRows } from "@/lib/ads/cohortDraft/bridgeToExperiments";
import { copyFromGeneratedAd } from "../generation/buildCreativeContext";

// Slot-architecture v1: ad output now includes strategy_reasoning (CoT first)
// and primary_text_breakdown (slot array). primary_text is derived from
// breakdown.join(" ") — runBatch reconciles them.
const validGeneratedAd = {
  strategy_reasoning:
    "Problem-aware audience. PAS framework. Headline strategy: contradiction. PROBLEM cites review:r_tee_1, MECHANISM cites brand_fact:pima_cotton, AGITATE and STAKE are generic supports.",
  primary_text_breakdown: [
    { slot: "PROBLEM", text: "Most basics feel like cardboard after three washes.", source: "review:r_tee_1" },
    { slot: "MECHANISM", text: "Long-staple Pima cotton gets softer over time.", source: "brand_fact:pima_cotton" },
    { slot: "STAKE", text: "Try it for thirty days, free returns if it doesn't become your favorite.", source: null },
  ],
  primary_text:
    "Most basics feel like cardboard after three washes. Long-staple Pima cotton gets softer over time. Try it for thirty days, free returns if it doesn't become your favorite.",
  primary_text_alternates: [
    "Three washes and most basics are cardboard. Pima cotton goes the other way and softens instead. Thirty days to decide, free returns.",
    "The tee you reach for should get better, not worse. Long-staple Pima does exactly that. Free returns for a month.",
  ],
  headline: "Soft, fitted, lasting",
  headline_alternates: ["The tee that survives the dryer", "Why do basics go stiff?"],
  description: "Soft tee",
  cta: "SHOP_NOW",
};

const ASSET_ID = "11111111-1111-1111-1111-111111111111";

describe("generation → cohort_drafts → bridge round-trip", () => {
  it("singleAdCreativeSchema output is bridge-ready when written via applyRowUpdate", () => {
    expect(() => singleAdCreativeSchema.parse(validGeneratedAd)).not.toThrow();

    let creative = makeBlankCreative({ ad_index: 0, ad_set_role: "cold" });
    creative = applyRowUpdate(creative, "angle", { label: "Benefit-led", awareness_level: "solution_aware" });
    creative = applyRowUpdate(creative, "cta", validGeneratedAd.cta);
    creative = applyRowUpdate(creative, "asset", ASSET_ID);
    // Through the REAL mapper, not a hand-built copy object. Hand-building it is
    // how this test kept passing while the pipeline shipped one wording of five.
    creative = applyRowUpdate(creative, "copy", copyFromGeneratedAd(validGeneratedAd));

    expect(deriveStatus(creative)).toBe("complete");

    const { experiments, adsPerExperimentIndex } = bridgeCohortToRows(
      reconcileStatuses([creative]),
    );
    expect(experiments).toHaveLength(1);
    expect(experiments[0].hooks).toBeUndefined(); // hook field removed
    // ⚠️ EVERY WORDING HAS TO SURVIVE THE BRIDGE. Meta accepts five bodies and
    // five titles per ad and chooses between them for each person who sees it.
    // Until 2026-08-19 the arrays existed the whole way down and each held one
    // string, so the bridge looked healthy while shipping a single option.
    expect(experiments[0].headlines[0]).toEqual({ text: validGeneratedAd.headline });
    expect(experiments[0].headlines.map((h) => h.text)).toEqual([
      validGeneratedAd.headline,
      ...validGeneratedAd.headline_alternates,
    ]);
    expect(experiments[0].primary_text.map((p) => p.text)).toEqual([
      validGeneratedAd.primary_text,
      ...validGeneratedAd.primary_text_alternates,
    ]);
    expect(experiments[0].ctas).toContainEqual({ text: "SHOP_NOW" });
    expect(adsPerExperimentIndex[0]).toHaveLength(1);
    expect(adsPerExperimentIndex[0][0].asset_id).toBe(ASSET_ID);
  });

  it("multi-ad multi-angle cohort produces grouped experiments", () => {
    const angles = [
      { label: "Benefit-led", awareness: "solution_aware" },
      { label: "Social proof", awareness: "problem_aware" },
    ];

    let nextIdx = 0;
    const creatives = [];
    for (const angle of angles) {
      for (let i = 0; i < 2; i++) {
        let c = makeBlankCreative({ ad_index: nextIdx++, ad_set_role: "cold" });
        c = applyRowUpdate(c, "angle", { label: angle.label, awareness_level: angle.awareness });
        c = applyRowUpdate(c, "cta", "LEARN_MORE");
        c = applyRowUpdate(c, "asset", ASSET_ID);
        c = applyRowUpdate(c, "copy", {
          primary_texts: [{ text: `Primary text body ${nextIdx}.`, length: 20 }],
          headlines: [{ text: `Headline ${nextIdx}`, length: 12 }],
          descriptions: [],
        });
        creatives.push(c);
      }
    }

    const { experiments, adsPerExperimentIndex } = bridgeCohortToRows(reconcileStatuses(creatives));
    expect(experiments).toHaveLength(2);
    expect(adsPerExperimentIndex.flat()).toHaveLength(4);
    const labels = experiments.map((e) => e.angle_id).sort();
    expect(labels).toEqual(["benefit_led", "social_proof"]);
  });
});
