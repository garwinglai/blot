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

const validGeneratedAd = {
  hook: "Six clicks to your next favorite tee",
  headline: "Soft, fitted, lasting",
  primary_texts: [
    "We made this tee because most of the basics in your drawer probably feel like cardboard after three washes. Ours uses long-staple Pima cotton that gets softer over time instead of stiffer, fits closer through the shoulders without binding, and survives a hundred cycles. Pick a color and try it for thirty days. Free returns.",
    "Tired of replacing your white tees every six months because they yellow or go see-through? This one uses a heavier cotton that holds its shape through dozens of washes and looks intentional whether you wear it under a blazer for work or with jeans on the weekend. Free shipping over fifty. Nine colors.",
  ],
  description: "Soft tee",
  cta: "SHOP_NOW",
  reasoning: "Hook leads with specificity; primary texts vary problem vs. solution framing",
};

const ASSET_ID = "11111111-1111-1111-1111-111111111111";

describe("generation → cohort_drafts → bridge round-trip", () => {
  it("singleAdCreativeSchema output is bridge-ready when written via applyRowUpdate", () => {
    expect(() => singleAdCreativeSchema.parse(validGeneratedAd)).not.toThrow();

    let creative = makeBlankCreative({ ad_index: 0, ad_set_role: "cold" });
    creative = applyRowUpdate(creative, "angle", { label: "Benefit-led", awareness_level: "solution_aware" });
    creative = applyRowUpdate(creative, "hook", validGeneratedAd.hook);
    creative = applyRowUpdate(creative, "cta", validGeneratedAd.cta);
    creative = applyRowUpdate(creative, "asset", ASSET_ID);
    creative = applyRowUpdate(creative, "copy", {
      primary_texts: validGeneratedAd.primary_texts.map((t) => ({ text: t, length: t.length })),
      headlines: [{ text: validGeneratedAd.headline, length: validGeneratedAd.headline.length }],
      descriptions: [{ text: validGeneratedAd.description, length: validGeneratedAd.description.length }],
    });

    expect(deriveStatus(creative)).toBe("complete");

    const { experiments, adsPerExperimentIndex } = bridgeCohortToRows(
      reconcileStatuses([creative]),
    );
    expect(experiments).toHaveLength(1);
    expect(experiments[0].hooks).toContainEqual({ text: validGeneratedAd.hook });
    expect(experiments[0].headlines).toContainEqual({ text: validGeneratedAd.headline });
    expect(experiments[0].primary_text).toHaveLength(2);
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
        c = applyRowUpdate(c, "hook", `Hook ${nextIdx} for ${angle.label}`);
        c = applyRowUpdate(c, "cta", "LEARN_MORE");
        c = applyRowUpdate(c, "asset", ASSET_ID);
        c = applyRowUpdate(c, "copy", {
          primary_texts: [{ text: "Primary text body.", length: 18 }],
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
