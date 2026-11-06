import { describe, it, expect } from "vitest";
import { resolveImageModel } from "../models";

describe("resolveImageModel", () => {
  it("auto → Nano Banana regardless of ref count", () => {
    expect(resolveImageModel({ model: "auto", refCount: 1 }).entry.id).toBe("nanobanana");
    expect(resolveImageModel({ model: "auto", refCount: 5 }).entry.id).toBe("nanobanana");
  });

  it("empty/missing model → Nano Banana (no note)", () => {
    const r = resolveImageModel({ refCount: 3 });
    expect(r.entry.id).toBe("nanobanana");
    expect(r.note).toBeUndefined();
  });

  it("respects a manual pick that fits the ref count", () => {
    expect(resolveImageModel({ model: "seedream4", refCount: 4 }).entry.id).toBe("seedream4");
    expect(resolveImageModel({ model: "fluxkontext", refCount: 2 }).entry.id).toBe("fluxkontext");
  });

  it("falls back to Nano Banana when Flux is asked for too many refs, with a note", () => {
    const r = resolveImageModel({ model: "fluxkontext", refCount: 3 });
    expect(r.entry.id).toBe("nanobanana");
    expect(r.note).toMatch(/Flux Kontext Max/);
    expect(r.note).toMatch(/3/);
  });

  it("falls back when Seedream exceeds its ref ceiling", () => {
    const r = resolveImageModel({ model: "seedream4", refCount: 7 });
    expect(r.entry.id).toBe("nanobanana");
    expect(r.note).toMatch(/Seedream 4/);
  });

  it("an unknown model id falls back to the default", () => {
    expect(resolveImageModel({ model: "nope", refCount: 1 }).entry.id).toBe("nanobanana");
  });
});

describe("withResolution", async () => {
  const { withResolution } = await import("../models");
  it("sends a size only to Nano Banana, which takes one", () => {
    expect(withResolution("fal-ai/nano-banana-pro/edit", "2K")).toEqual({ resolution: "2K" });
    expect(withResolution("google/nano-banana-2.1/edit", "2K")).toEqual({ resolution: "2K" });
    expect(withResolution("fal-ai/bytedance/seedream/v4/edit", "2K")).toEqual({});
    expect(withResolution("fal-ai/nano-banana-pro/edit", null)).toEqual({});
  });
});
