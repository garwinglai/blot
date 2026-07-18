import { describe, it, expect } from "vitest";
import { buildCohortDirectionsPrompt } from "../buildCohortDirectionsPrompt";
import { isCohortDiversityEnabled } from "../planCohortVisualDirections";

const CTX = {
  business: { industry: "Pets & Animals", target_audience: "design-obsessed pet parents" },
  brand: { value_props: ["washable", "looks good in your home"] },
};
const ADS = [
  { ad_index: 0, angle: { label: "Looks like it belongs", buyer_reason: "ugly pet gear ruins a nice room", angle_strategy: "identity", awareness_level: "solution_aware", hook: "Why does every pee pad look like a hospital supply?" } },
  { ad_index: 1, angle: { label: "One pad beats a year of disposables", buyer_reason: "sick of re-buying pads", angle_strategy: "cost" } },
];

describe("buildCohortDirectionsPrompt — set-level art direction with forced diversity", () => {
  const prompt = buildCohortDirectionsPrompt({ creativeCtx: CTX, ads: ADS, product: { title: "Ellie Pad" }, hasProductImage: true });

  it("directs the WHOLE set together (names the ad count)", () => {
    expect(prompt).toMatch(/set of 2 Meta ad/i);
  });

  it("lists every ad with its angle so the model can differentiate them", () => {
    expect(prompt).toContain("Ad 0:");
    expect(prompt).toContain("Ad 1:");
    expect(prompt).toContain("Looks like it belongs");
    expect(prompt).toContain("One pad beats a year of disposables");
  });

  it("mandates spreading environment, lighting, and camera across the set", () => {
    expect(prompt).toMatch(/no two ads may share the same environment/i);
    expect(prompt).toMatch(/vary the lighting/i);
    expect(prompt).toMatch(/vary the camera/i);
  });

  it("surfaces the approved hook so the ad leads with it", () => {
    expect(prompt).toContain("Why does every pee pad look like a hospital supply?");
    expect(prompt).toMatch(/lead this ad's copy with it/i);
  });

  it("mandates a distinct hook per ad within the same angle (no repeats)", () => {
    expect(prompt).toMatch(/hooks? MUST be DISTINCT/i);
    expect(prompt).toMatch(/scene must visually argue its HOOK/i);
  });

  it("no longer references the deleted style anchor", () => {
    expect(prompt).not.toMatch(/style anchor/i);
  });

  it("keeps the product locked and lets each ad decide on-image text", () => {
    expect(prompt).toMatch(/product photo is locked/i);
    // On-image words are now a per-ad decision (overlay_text), not banned outright.
    expect(prompt).toContain("overlay_text");
    expect(prompt).toMatch(/Words on the image/i);
  });

  it("steers the whole set native, not cinematic", () => {
    expect(prompt).toMatch(/NATIVE/);
    expect(prompt).toMatch(/no cinematic color grad/i);
  });

  it("holds diversity subordinate to the angle (never betray the angle for variety)", () => {
    expect(prompt).toMatch(/diversity never means forcing a scene that betrays the angle/i);
  });

  it("notes the product photo is attached when present", () => {
    expect(prompt).toMatch(/photo of the actual product is attached/i);
    const noImg = buildCohortDirectionsPrompt({ creativeCtx: CTX, ads: ADS, hasProductImage: false });
    expect(noImg).not.toMatch(/photo of the actual product is attached/i);
  });
});

describe("isCohortDiversityEnabled — kill switch (default on)", () => {
  const orig = process.env.CREATIVE_COHORT_DIVERSITY_ENABLED;

  it("defaults on when unset", () => {
    delete process.env.CREATIVE_COHORT_DIVERSITY_ENABLED;
    expect(isCohortDiversityEnabled()).toBe(true);
    if (orig !== undefined) process.env.CREATIVE_COHORT_DIVERSITY_ENABLED = orig;
  });

  it('only "false" disables it (kill switch)', () => {
    process.env.CREATIVE_COHORT_DIVERSITY_ENABLED = "false";
    expect(isCohortDiversityEnabled()).toBe(false);
    process.env.CREATIVE_COHORT_DIVERSITY_ENABLED = "true";
    expect(isCohortDiversityEnabled()).toBe(true);
    if (orig === undefined) delete process.env.CREATIVE_COHORT_DIVERSITY_ENABLED;
    else process.env.CREATIVE_COHORT_DIVERSITY_ENABLED = orig;
  });
});
