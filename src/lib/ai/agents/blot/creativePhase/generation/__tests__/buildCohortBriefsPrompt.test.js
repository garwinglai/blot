import { describe, it, expect } from "vitest";
import { buildCohortBriefsPrompt } from "../buildCohortBriefsPrompt";
import { isCohortBriefEnabled } from "../planCohortBriefs";

const CTX = {
  business: { industry: "Pets & Animals", target_audience: "design-obsessed pet parents" },
  brand: { value_props: ["washable", "looks good in your home"] },
};
const ADS = [
  { ad_index: 0, angle: { label: "Looks like it belongs", buyer_reason: "ugly pet gear ruins a nice room", angle_strategy: "identity", awareness_level: "solution_aware", hook: "Why does every pee pad look like a hospital supply?" } },
  { ad_index: 1, angle: { label: "One pad beats a year of disposables", buyer_reason: "sick of re-buying pads", angle_strategy: "cost" } },
];

describe("buildCohortBriefsPrompt — set-level COPY brief", () => {
  const prompt = buildCohortBriefsPrompt({ creativeCtx: CTX, ads: ADS, product: { title: "Ellie Pad" }, hasProductImage: true });

  it("briefs the WHOLE set together (names the ad count)", () => {
    expect(prompt).toMatch(/set of 2 Meta ad/i);
  });

  it("lists every ad with its angle so the hooks can differ", () => {
    expect(prompt).toContain("Ad 0:");
    expect(prompt).toContain("Ad 1:");
    expect(prompt).toContain("Looks like it belongs");
    expect(prompt).toContain("One pad beats a year of disposables");
  });

  it("carries the approved hook through so copy leads with what the owner signed off on", () => {
    expect(prompt).toContain("Why does every pee pad look like a hospital supply?");
    expect(prompt).toMatch(/lead with THAT line/i);
  });

  it("requires distinct hooks for ads sharing an angle", () => {
    expect(prompt).toMatch(/hooks MUST be DISTINCT/i);
  });

  // The point of the rewrite: this pass must not art-direct. A scene written
  // here is what over-specified the image model into the same flat shot.
  it("explicitly refuses to art-direct", () => {
    expect(prompt).toMatch(/You are NOT art-directing/i);
    expect(prompt).toMatch(/do not describe scenes, settings, props, lighting, or camera/i);
  });

  it("carries no aesthetic mandate of any kind", () => {
    expect(prompt).not.toMatch(/cinematic/i);
    expect(prompt).not.toMatch(/even light/i);
    expect(prompt).not.toMatch(/everyday setting/i);
    expect(prompt).not.toMatch(/flat-lay/i);
  });

  it("still decides on-image words (a copy call, not a look call)", () => {
    expect(prompt).toMatch(/Words on the image/i);
    expect(prompt).toContain("overlay_text");
  });

  it("notes the product photo is attached when present", () => {
    expect(prompt).toMatch(/photo of the actual product is attached/i);
    const noImg = buildCohortBriefsPrompt({ creativeCtx: CTX, ads: ADS, hasProductImage: false });
    expect(noImg).not.toMatch(/photo of the actual product is attached/i);
  });
});

describe("isCohortBriefEnabled — kill switch (default on)", () => {
  const origNew = process.env.CREATIVE_COHORT_BRIEF_ENABLED;
  const origOld = process.env.CREATIVE_COHORT_DIVERSITY_ENABLED;
  const restore = () => {
    if (origNew === undefined) delete process.env.CREATIVE_COHORT_BRIEF_ENABLED;
    else process.env.CREATIVE_COHORT_BRIEF_ENABLED = origNew;
    if (origOld === undefined) delete process.env.CREATIVE_COHORT_DIVERSITY_ENABLED;
    else process.env.CREATIVE_COHORT_DIVERSITY_ENABLED = origOld;
  };

  it("defaults on when unset", () => {
    delete process.env.CREATIVE_COHORT_BRIEF_ENABLED;
    delete process.env.CREATIVE_COHORT_DIVERSITY_ENABLED;
    expect(isCohortBriefEnabled()).toBe(true);
    restore();
  });

  it('only "false" disables it (kill switch)', () => {
    process.env.CREATIVE_COHORT_BRIEF_ENABLED = "false";
    expect(isCohortBriefEnabled()).toBe(false);
    process.env.CREATIVE_COHORT_BRIEF_ENABLED = "true";
    expect(isCohortBriefEnabled()).toBe(true);
    restore();
  });

  // The old env var stays honored so a deploy that already killed this pass
  // doesn't silently turn it back on under the new name.
  it("still honors the older CREATIVE_COHORT_DIVERSITY_ENABLED kill switch", () => {
    delete process.env.CREATIVE_COHORT_BRIEF_ENABLED;
    process.env.CREATIVE_COHORT_DIVERSITY_ENABLED = "false";
    expect(isCohortBriefEnabled()).toBe(false);
    restore();
  });
});
