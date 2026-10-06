import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildImageManifest, resolveImageByName } from "@/lib/ai/shared/imageManifest";

const src = (p) => readFileSync(join(process.cwd(), p), "utf8");
const runBlot = src("src/lib/ai/agents/blot/runBlot.js");

/**
 * Blot can point at one of the images the owner shared, by name, and the server
 * turns that name back into a url. This is what makes "no, the first one" work
 * and what stops an image the owner moved on from reaching the image model.
 */
describe("naming the image to build from", () => {
  /**
   * ⚠️ THE MANIFEST IS PART OF ctx, NOT BOLTED ON AFTER. It used to be assigned
   * ~200 lines below the ctx literal, after the tools were already built. That
   * holds only while nothing else starts a stream in between — and something
   * did: a creative-phase turn ran generate_creative against an EMPTY manifest,
   * so a named image resolved to nothing and the narrowing silently did nothing.
   * Anything a tool reads off ctx belongs in the literal.
   */
  it("carries the manifest on ctx from the moment ctx exists", () => {
    const literalAt = runBlot.indexOf("const ctx = {");
    const buildAt = runBlot.indexOf("const imageManifest = buildImageManifest({");
    expect(buildAt).toBeGreaterThan(-1);
    expect(buildAt).toBeLessThan(literalAt);
    // Named as a property of the literal, not assigned later.
    expect(runBlot.slice(literalAt, literalAt + 400)).toContain("imageManifest,");
    expect(runBlot).not.toContain("ctx.imageManifest =");
  });

});

/**
 * The end-to-end shape of the scenario this was built for: share a reference,
 * replace it, then change your mind back.
 */
describe("the change-of-mind this exists for", () => {
  const A = "https://s/storage/v1/object/assets/u1/nike.jpg?token=a";
  const B = "https://s/storage/v1/object/assets/u1/adidas.jpg?token=b";
  const manifest = buildImageManifest({
    history: [
      { role: "user", metadata: { image_urls: [A], image_names: ["nike.jpg"], reference_image_urls: [A] } },
      { role: "user", metadata: { image_urls: [B], image_names: ["adidas.jpg"], reference_image_urls: [B] } },
    ],
  });

  it("can still reach the reference that was replaced", () => {
    expect(resolveImageByName(manifest, "nike.jpg")?.url).toBe(A);
  });

  it("narrows to exactly the one named, so the other cannot bleed in", () => {
    const picked = ["nike.jpg"].map((n) => resolveImageByName(manifest, n));
    expect(picked.map((e) => e.url)).toEqual([A]);
    expect(picked.map((e) => e.url)).not.toContain(B);
  });

  it("knows which turn each came from, so 'the first one' is answerable", () => {
    expect(manifest.find((e) => e.turn === 1).name).toBe("nike.jpg");
    expect(manifest.find((e) => e.turn === 2).name).toBe("adidas.jpg");
  });
});
