/**
 * Text-to-image is the first path that can produce an image with no reference at
 * all. Two things have to hold or it quietly costs money or quietly lies:
 *
 *  1. IT MUST PICK A T2I SLUG. Most catalog entries only expose an /edit
 *     endpoint, which cannot run without an input image. Resolving to one of
 *     those would send a request that can only fail.
 *  2. EVERY SLUG IT CAN REACH MUST BE PRICED. An unpriced slug does not throw —
 *     creditConfig falls back to DEFAULT_GEN_COST and bills the wrong amount
 *     silently. That is an undercharge nobody ever sees.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync } from "fs";
import { resolveImageModel, t2iSlugFor, T2I_QUALITY_SLUG, T2I_DRAFT_SLUG, IMAGE_MODELS } from "../models";

const runFalOp = vi.fn();
vi.mock("../run", async () => {
  const actual = await vi.importActual("../run");
  return { ...actual, runFalOp: (...a) => runFalOp(...a) };
});

const { generateImage } = await import("../generateImage");

beforeEach(() => {
  runFalOp.mockReset().mockResolvedValue({
    ok: true,
    data: { images: [{ url: "https://out.png", width: 1024, height: 1024 }] },
  });
});

describe("model resolution for a zero-reference call", () => {
  it("only picks an entry that can actually do text-to-image", () => {
    const { entry } = resolveImageModel({ refCount: 0 });
    expect(entry.t2iSlug).toBeTruthy();
  });

  it("substitutes when the user's pick can only edit", () => {
    const { entry, note } = resolveImageModel({ refCount: 0, model: "fluxkontext" });
    expect(entry.t2iSlug).toBeTruthy();
    expect(note).toMatch(/only edit an existing image/i);
  });

  it("leaves ordinary image-to-image resolution alone", () => {
    const { entry, note } = resolveImageModel({ refCount: 2, model: "fluxkontext" });
    expect(entry.id).toBe("fluxkontext");
    expect(note).toBeUndefined();
  });
});

describe("draft vs quality tier", () => {
  it("uses the economy slug for throwaway candidates", () => {
    const { entry } = resolveImageModel({ refCount: 0 });
    expect(t2iSlugFor(entry, { draft: true })).toBe(T2I_DRAFT_SLUG);
  });

  it("uses the quality slug by default", () => {
    const { entry } = resolveImageModel({ refCount: 0 });
    expect(t2iSlugFor(entry)).toBe(T2I_QUALITY_SLUG);
  });

  it("never returns undefined, even for an entry with no t2i slug", () => {
    expect(t2iSlugFor({}, { draft: true })).toBe(IMAGE_MODELS.generate.slug);
  });
});

describe("every reachable t2i slug is priced", () => {
  // Reading the config as text keeps this honest: importing costUsdForGeneration
  // would exercise the DEFAULT_GEN_COST fallback rather than prove a real entry.
  const config = readFileSync("src/lib/billing/creditConfig.js", "utf8");

  it.each([T2I_QUALITY_SLUG, T2I_DRAFT_SLUG, IMAGE_MODELS.generate.slug])(
    "%s has a price in GEN_COSTS_USD",
    (slug) => {
      expect(config).toContain(`"${slug}"`);
    },
  );
});

describe("generateImage", () => {
  it("sends a prompt and NO image_urls", async () => {
    await generateImage({ instruction: "a matte black mug", meter: { userId: "u" } });
    const call = runFalOp.mock.calls[0][0];
    expect(call.op).toBe("generate");
    expect(call.input.prompt).toBe("a matte black mug");
    expect(call.input.image_urls).toBeUndefined();
  });

  it("refuses an empty instruction before spending anything", async () => {
    const out = await generateImage({ instruction: "   " });
    expect(out.ok).toBe(false);
    expect(runFalOp).not.toHaveBeenCalled();
  });

  it("passes the meter through so credits are reserved", async () => {
    const meter = { userId: "u1", supabase: {} };
    await generateImage({ instruction: "a mug", meter });
    expect(runFalOp.mock.calls[0][0].meter).toBe(meter);
  });

  it("passes aspect ratio when asked", async () => {
    await generateImage({ instruction: "a mug", aspectRatio: "9:16" });
    expect(runFalOp.mock.calls[0][0].input.aspect_ratio).toBe("9:16");
  });

  it("returns a clear error when the model returns no image", async () => {
    runFalOp.mockResolvedValue({ ok: true, data: {} });
    const out = await generateImage({ instruction: "a mug" });
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/no image/i);
  });

  it("passes a Fal failure straight through", async () => {
    runFalOp.mockResolvedValue({ ok: false, error: "busy", suggestion: "wait" });
    const out = await generateImage({ instruction: "a mug" });
    expect(out).toEqual({ ok: false, error: "busy", suggestion: "wait" });
  });
});
