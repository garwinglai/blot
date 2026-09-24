import { describe, it, expect } from "vitest";
import { buildCohortBriefsPrompt } from "../buildCohortBriefsPrompt";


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

  /**
   * ⚠️ IT USED TO SAY "or a close variant", AND A CLOSE VARIANT IS WHAT CAME BACK. Live
   * 2026-09-23 an approved "An agency wants $2,000 a month..." shipped as "...a monthly
   * retainer...", with the picture still reading $2,000. planCohortBriefs now restores the
   * approved string verbatim, so this prompt must tell the model the truth about that rather
   * than invite an edit it cannot keep.
   */
  it("shows the approved hook as LOCKED, never as a line to vary", () => {
    expect(prompt).toContain("Why does every pee pad look like a hospital supply?");
    expect(prompt).toMatch(/LOCKED hook/);
    expect(prompt).toMatch(/character for character/i);
    expect(prompt).not.toMatch(/close variant/i);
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

