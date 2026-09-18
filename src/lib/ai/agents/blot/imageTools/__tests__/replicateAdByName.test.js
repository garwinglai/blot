import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = (p) => readFileSync(join(process.cwd(), p), "utf8");
const tool = src("src/lib/ai/agents/blot/imageTools/replicateAd.js");

/**
 * replicate_ad refuses to guess which shared image is the ad to copy, which is
 * right — a wrong guess spends a paid generation building the owner's ad around
 * somebody else's product. But refusing is only useful if their answer can get
 * back in. It could not: the only image input was a url the model is told (also
 * rightly) never to retype, so the same inputs produced the same "I can't tell"
 * every call.
 *
 * ⚠️ Observed live 2026-09-17: three clarifying questions in a row, the last one
 * after the owner had named the exact file. A name is the handle that ends it.
 */
describe("settling which image is the reference", () => {
  it("takes the reference by name", () => {
    expect(tool).toContain("reference_image_name: z.string().optional()");
    expect(tool).toContain("element_image_names: z.array(z.string()).optional()");
  });

  it("prefers the name over the url the model is told not to retype", () => {
    expect(tool).toContain("over reference_image_url always");
  });

  /** ⚠️ Resolved BEFORE the ambiguity gate, or a named reference still asks. */
  it("resolves the name before it decides it is confused", () => {
    const resolveAt = tool.indexOf("if (!referenceUrl && reference_image_name)");
    const gateAt = tool.indexOf("resolved.ambiguous && !referenceUrl");
    expect(resolveAt).toBeGreaterThan(-1);
    expect(gateAt).toBeGreaterThan(-1);
    expect(resolveAt).toBeLessThan(gateAt);
  });

  it("reads the manifest off the live context, not a build-time copy", () => {
    expect(tool).toContain('Array.isArray(context?.imageManifest) ? context.imageManifest : []');
    expect(src("src/lib/ai/agents/blot/imageTools/buildImageTools.js")).toContain("createReplicateAdTool(context)");
  });

  it("refuses a name it does not have instead of guessing", () => {
    expect(tool).toContain('error: "unknown_image_name"');
    expect(tool).toContain("images_available: manifest.map((e) => e.name)");
  });

  /** The clarify must say HOW to come back, or Blot asks the same thing again. */
  it("tells Blot to come back with the name", () => {
    expect(tool).toContain("WITH reference_image_name set");
    expect(tool).toContain("the same question a second");
  });
});
