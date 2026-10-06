import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

/**
 * Who gets a defect screen, and who does not.
 *
 * ## ⚠️ THE RULE IS "IS ANYBODY WAITING", AND IT IS SPREAD ACROSS FIVE CALL SITES
 *
 * A chat render happens with a person watching a spinner, so the screen costs
 * them a vision call and then a whole second image on the slowest step in the
 * product. The campaign build renders with nobody watching, so the same spend
 * costs nothing anyone feels and the gate stays on there.
 *
 * ⚠️ AND THE GATE WAS NOT EARNING IT ON THE CHAT PATH. Measured 2026-09-11 over
 * 30 days and 225 renders: 13 rerolls, ZERO carrying a correction. Every one
 * re-sent a byte-identical prompt to the same model — the thing renderCreative
 * Checked's own notes record as measured and rejected. `headline_missing` is the
 * only defect with no entry in CORRECTIONS, so all 13 were that one finding.
 *
 * ⚠️ WHY THIS IS A SOURCE TEST. The policy is one flag at each of five call sites
 * in four files, and every one of those files mocks renderCreativeChecked in its
 * own suite — which is precisely why nothing caught the flag being absent. What
 * can actually go wrong here is a call site drifting from the other four, and
 * that is a fact about the files.
 */

const read = (rel) => readFileSync(join(process.cwd(), "src/lib/ai/agents/blot", rel), "utf8");

/** The chat image tools. A person is watching every one of these. */
const WATCHED = [
  ["compose_images", "imageTools/composeImages.js"],
];

describe("renders somebody is waiting on", () => {
  it.each(WATCHED)("%s asks for one image, not two", (_name, path) => {
    const src = read(path);
    // The call exists at all — otherwise this passes by describing nothing.
    expect(src).toContain("renderCreativeChecked({");
    expect(src).toContain("enabled: false");
  });
});

/**
 * ⚠️ THE BUILD KEEPS ITS GATE, and this is the half that stops the change
 * spreading. A replication can come back wearing the reference brand's mark, and
 * nothing else in that pipeline would ever notice.
 */
describe("renders nobody is waiting on", () => {
  // Every ad the writer wrote, in chat or the campaign build, is drawn here (migration item 6).
  it("the ad drawing still screens for defects", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/ads/creative/v2/render/renderV2Creative.js"), "utf8");
    expect(src).toContain("renderCreativeChecked({");
    expect(src).not.toContain("enabled: false");
  });
});

/**
 * ⚠️ THE HOLE IS STILL OPEN AND MUST STAY WRITTEN DOWN. Turning the chat path off
 * did not fix `headline_missing`; it only stopped one caller paying for it. If the
 * screen is ever switched back on for chat, that defect needs a correction or it
 * needs to stop triggering a reroll. It currently does neither, and the reroll it
 * buys is a byte-identical prompt.
 */
describe("the defect with no correction", () => {
  it("is still the one gap in the corrections table", async () => {
    const { correctionFor } = await import(
      "../../creativePhase/generation/renderCreativeChecked"
    );
    expect(correctionFor(["headline_missing"])).toBe("");
    // Every other finding the inspector can report does have something to say.
    for (const d of [
      "garbled_text", "cropped_text", "duplicated_text", "foreign_brand",
      "spec_leak", "invented_figure", "advertiser_unidentifiable", "unwanted_text",
    ]) {
      expect(correctionFor([d]), d).not.toBe("");
    }
  });
});
