import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildImageManifest, resolveImageByName, narrowSeedsToNames } from "@/lib/ai/shared/imageManifest";

const src = (p) => readFileSync(join(process.cwd(), p), "utf8");
const tool = src("src/lib/ai/agents/blot/creativePhase/tools/generateCreative.js");
const runBlot = src("src/lib/ai/agents/blot/runBlot.js");

/**
 * Blot can point at one of the images the owner shared, by name, and the server
 * turns that name back into a url. This is what makes "no, the first one" work
 * and what stops an image the owner moved on from reaching the image model.
 */
describe("naming the image to build from", () => {
  it("takes names, never urls", () => {
    expect(tool).toContain("use_images: z");
    expect(tool).toContain(".array(z.string())");
    // ⚠️ A ~200-char signed url in tool JSON is the bug that 400'd whole turns.
    expect(tool).toContain("Names only; never a URL.");
  });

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

  it("hands the tool the same ctx object, never a copy", () => {
    const builder = src("src/lib/ai/agents/blot/simple/buildSimpleCreativeTools.js");
    expect(builder).toContain("createGenerateCreativeTool(ctx)");
    expect(builder).not.toContain("createGenerateCreativeTool({ ...ctx");
    expect(tool).toContain("export function createGenerateCreativeTool(ctx)");
    // Read off ctx at execute time, never captured at build time.
    expect(tool).toContain("Array.isArray(ctx.imageManifest) ? ctx.imageManifest : []");
  });

  it("resolves each name against the same list Blot was shown", () => {
    expect(tool).toContain("narrowSeedsToNames({ manifest, seeds: allSeeds, names: use_images })");
  });

  /** An unknown name stops, loudly, with the real list — it never falls back to recency. */
  it("refuses an unknown name instead of guessing", () => {
    expect(tool).toContain('error: "unknown_image_name"');
    expect(tool).toContain("images_available: manifest.map((e) => e.name)");
    expect(tool).toContain("narrowed.unknown.length > 0");
  });

  /** Omitted, nothing changes: every shared image is a seed, exactly as before. */
  it("leaves the old behaviour alone when no name is given", () => {
    expect(tool).toContain("let seeds = allSeeds;");
    expect(tool).toContain("if (Array.isArray(use_images) && use_images.length > 0)");
  });

});

/**
 * The narrowing itself, on the shape the tool actually passes it. This is the
 * step that decides which pictures reach the image model.
 */
describe("narrowing the seeds to the named images", () => {
  const A = "https://s/storage/v1/object/assets/u1/nike.jpg?token=a";
  const B = "https://s/storage/v1/object/assets/u1/adidas.jpg?token=b";
  const C = "https://s/storage/v1/object/assets/u1/bottle.jpg?token=c";
  const manifest = buildImageManifest({
    history: [
      { role: "user", metadata: { image_urls: [A], image_names: ["nike.jpg"], reference_image_urls: [A] } },
      { role: "user", metadata: { image_urls: [B], image_names: ["adidas.jpg"], reference_image_urls: [B] } },
    ],
    imageUrls: [C],
    imageNames: ["bottle.jpg"],
  });
  // What resolveCreativeSeedImages would have handed over: everything, recency-ordered.
  const allSeeds = [
    { url: C, productId: "prod-1" },
    { url: B, productId: null },
    { url: A, productId: null },
  ];

  /** ⚠️ THE POINT OF THE WHOLE FEATURE: the retracted image does not come along. */
  it("drops everything the owner did not name", () => {
    const { seeds, unknown } = narrowSeedsToNames({ manifest, seeds: allSeeds, names: ["adidas.jpg"] });
    expect(unknown).toEqual([]);
    expect(seeds.map((s) => s.url)).toEqual([B]);
    expect(seeds.map((s) => s.url)).not.toContain(A);
  });

  it("keeps the order Blot named them in", () => {
    const { seeds } = narrowSeedsToNames({ manifest, seeds: allSeeds, names: ["bottle.jpg", "nike.jpg"] });
    expect(seeds.map((s) => s.url)).toEqual([C, A]);
  });

  /** A seed already carries product grounding; narrowing must not throw it away. */
  it("keeps the productId the seed resolver worked out", () => {
    const { seeds } = narrowSeedsToNames({ manifest, seeds: allSeeds, names: ["bottle.jpg"] });
    expect(seeds[0].productId).toBe("prod-1");
  });

  /** A manifest image that was never a seed still resolves, with no grounding. */
  it("can name an image the seed resolver never saw", () => {
    const { seeds } = narrowSeedsToNames({ manifest, seeds: [], names: ["nike.jpg"] });
    expect(seeds).toEqual([{ url: A, productId: null }]);
  });

  /**
   * ⚠️ NEVER FALL BACK ON AN UNKNOWN NAME. Quietly reverting to "everything
   * recent" puts the retracted image straight back in, with nobody told.
   */
  it("reports an unknown name and narrows to nothing", () => {
    const { seeds, unknown } = narrowSeedsToNames({ manifest, seeds: allSeeds, names: ["puma.jpg"] });
    expect(unknown).toEqual(["puma.jpg"]);
    expect(seeds).toEqual([]);
  });

  it("reports every unknown name, not just the first", () => {
    const { unknown } = narrowSeedsToNames({ manifest, seeds: allSeeds, names: ["puma.jpg", "nike.jpg", "reebok.jpg"] });
    expect(unknown).toEqual(["puma.jpg", "reebok.jpg"]);
  });

  it("does not seed the same picture twice when named twice", () => {
    const { seeds } = narrowSeedsToNames({ manifest, seeds: allSeeds, names: ["nike.jpg", "nike.jpg"] });
    expect(seeds).toHaveLength(1);
  });

  /** Signed tokens rotate: a re-signed url is the same picture, not a miss. */
  it("matches a named image whose url has been re-signed", () => {
    const resigned = "https://s/storage/v1/object/assets/u1/nike.jpg?token=NEW";
    const { seeds } = narrowSeedsToNames({ manifest, seeds: [{ url: resigned, productId: "p9" }], names: ["nike.jpg"] });
    expect(seeds).toEqual([{ url: resigned, productId: "p9" }]);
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
