import { describe, it, expect } from "vitest";
import {
  DERIVATION_TYPES,
  validateGeneratedImage,
  validateGeneratedImages,
  makeGeneratedImage,
  makeUploadedImage,
  markEntrySaved,
  updateEntryUrl,
  isEntrySaved,
  isUploadedEntry,
  derivationLabel,
} from "../generatedImagesEnvelope";

// ── validateGeneratedImage ────────────────────────────────────────────────

describe("validateGeneratedImage", () => {
  it("accepts a well-shaped entry", () => {
    const entry = makeGeneratedImage({
      id: "gen-1",
      url: "https://example.com/x.png",
      derivation_type: "bg_removed",
    });
    expect(validateGeneratedImage(entry).valid).toBe(true);
  });

  it("rejects non-object", () => {
    expect(validateGeneratedImage(null).valid).toBe(false);
    expect(validateGeneratedImage("str").valid).toBe(false);
  });

  it("requires non-empty string id", () => {
    expect(validateGeneratedImage({ id: "", url: "https://x.com/i", derivation_type: "bg_removed", generated_at: "2026-05-22" }).valid).toBe(false);
    expect(validateGeneratedImage({ id: 1, url: "https://x.com/i", derivation_type: "bg_removed", generated_at: "2026-05-22" }).valid).toBe(false);
  });

  it("requires http(s) url", () => {
    expect(validateGeneratedImage({ id: "g", url: "ftp://x", derivation_type: "bg_removed", generated_at: "2026-05-22" }).valid).toBe(false);
    expect(validateGeneratedImage({ id: "g", url: "/relative", derivation_type: "bg_removed", generated_at: "2026-05-22" }).valid).toBe(false);
  });

  it("rejects non-string derivation_type", () => {
    expect(validateGeneratedImage({ id: "g", url: "https://x", derivation_type: 5, generated_at: "2026-05-22" }).valid).toBe(false);
  });

  it("accepts both http and https urls", () => {
    expect(validateGeneratedImage({ id: "g", url: "http://x.com/a", derivation_type: "x", generated_at: "2026-05-22" }).valid).toBe(true);
    expect(validateGeneratedImage({ id: "g", url: "https://x.com/a", derivation_type: "x", generated_at: "2026-05-22" }).valid).toBe(true);
  });

  it("allows source_asset_id and saved_to_asset_id to be null OR strings", () => {
    const base = makeGeneratedImage({ id: "g", url: "https://x.com/a", derivation_type: "bg_removed" });
    expect(validateGeneratedImage({ ...base, source_asset_id: null }).valid).toBe(true);
    expect(validateGeneratedImage({ ...base, source_asset_id: "a-uuid" }).valid).toBe(true);
    expect(validateGeneratedImage({ ...base, source_asset_id: 5 }).valid).toBe(false);
  });
});

// ── validateGeneratedImages (array) ───────────────────────────────────────

describe("validateGeneratedImages", () => {
  it("accepts null/undefined as valid (no envelope)", () => {
    expect(validateGeneratedImages(null).valid).toBe(true);
    expect(validateGeneratedImages(undefined).valid).toBe(true);
  });

  it("rejects non-array", () => {
    const r = validateGeneratedImages({});
    expect(r.valid).toBe(false);
    expect(r.errors[0].reason).toMatch(/array/);
  });

  it("collects every bad entry's index + reason", () => {
    const arr = [
      makeGeneratedImage({ id: "g1", url: "https://x.com/a", derivation_type: "x" }),
      { id: "", url: "https://y.com/b", derivation_type: "x", generated_at: "2026-05-22" }, // bad id
      { id: "g3", url: "/relative", derivation_type: "x", generated_at: "2026-05-22" },     // bad url
    ];
    const r = validateGeneratedImages(arr);
    expect(r.valid).toBe(false);
    expect(r.errors).toHaveLength(2);
    expect(r.errors[0].index).toBe(1);
    expect(r.errors[1].index).toBe(2);
  });
});

// ── makeGeneratedImage / makeUploadedImage ────────────────────────────────

describe("makeGeneratedImage", () => {
  it("populates required fields and defaults", () => {
    const e = makeGeneratedImage({ id: "g1", url: "https://x.com/a", derivation_type: "bg_removed" });
    expect(e.id).toBe("g1");
    expect(e.saved_to_asset_id).toBeNull();
    expect(e.source_asset_id).toBeNull();
    expect(typeof e.generated_at).toBe("string");
    expect(new Date(e.generated_at).toString()).not.toBe("Invalid Date");
  });

  it("accepts optional dimensions + prompt", () => {
    const e = makeGeneratedImage({
      id: "g1", url: "https://x.com/a", derivation_type: "generated",
      width: 1024, height: 768, prompt: "a cat",
    });
    expect(e.width).toBe(1024);
    expect(e.prompt).toBe("a cat");
  });
});

describe("makeUploadedImage", () => {
  it("pre-populates saved_to_asset_id and sets derivation_type='upload'", () => {
    const e = makeUploadedImage({ url: "https://x.com/u", asset_id: "asset-1" });
    expect(e.derivation_type).toBe("upload");
    expect(e.saved_to_asset_id).toBe("asset-1");
    expect(e.id).toBe("asset-1");
  });
});

// ── markEntrySaved ────────────────────────────────────────────────────────

describe("markEntrySaved", () => {
  it("sets saved_to_asset_id on the matching entry only", () => {
    const arr = [
      makeGeneratedImage({ id: "g1", url: "https://x.com/a", derivation_type: "x" }),
      makeGeneratedImage({ id: "g2", url: "https://x.com/b", derivation_type: "x" }),
    ];
    const next = markEntrySaved(arr, "g2", "asset-uuid-1");
    expect(next[0].saved_to_asset_id).toBeNull();
    expect(next[1].saved_to_asset_id).toBe("asset-uuid-1");
  });

  it("does not mutate input", () => {
    const arr = [makeGeneratedImage({ id: "g1", url: "https://x.com/a", derivation_type: "x" })];
    const snap = JSON.parse(JSON.stringify(arr));
    markEntrySaved(arr, "g1", "asset-uuid");
    expect(arr).toEqual(snap);
  });

  it("returns input unchanged for non-array", () => {
    expect(markEntrySaved(null, "g1", "a")).toBeNull();
  });

  it("no-op when id not found", () => {
    const arr = [makeGeneratedImage({ id: "g1", url: "https://x.com/a", derivation_type: "x" })];
    const next = markEntrySaved(arr, "ghost", "a");
    expect(next[0].saved_to_asset_id).toBeNull();
  });
});

// ── updateEntryUrl ────────────────────────────────────────────────────────

describe("updateEntryUrl", () => {
  it("swaps only the matching entry's url, preserving every other field", () => {
    const arr = [
      { ...makeGeneratedImage({ id: "g1", url: "https://x.com/a", derivation_type: "generated" }), creative_context: { plan_id: "p1" } },
      makeGeneratedImage({ id: "g2", url: "https://x.com/b", derivation_type: "generated" }),
    ];
    const next = updateEntryUrl(arr, "g1", "https://x.com/edited");
    expect(next[0].url).toBe("https://x.com/edited");
    expect(next[0].creative_context).toEqual({ plan_id: "p1" }); // context kept
    expect(next[0].id).toBe("g1");
    expect(next[1].url).toBe("https://x.com/b"); // untouched
  });

  it("does not mutate input and no-ops on unknown id / non-array", () => {
    const arr = [makeGeneratedImage({ id: "g1", url: "https://x.com/a", derivation_type: "x" })];
    const snap = JSON.parse(JSON.stringify(arr));
    updateEntryUrl(arr, "g1", "https://x.com/new");
    expect(arr).toEqual(snap);
    expect(updateEntryUrl(arr, "ghost", "https://x.com/new")[0].url).toBe("https://x.com/a");
    expect(updateEntryUrl(null, "g1", "u")).toBeNull();
  });
});

// ── Predicates ────────────────────────────────────────────────────────────

describe("isEntrySaved / isUploadedEntry", () => {
  it("isEntrySaved is true only when saved_to_asset_id is set", () => {
    expect(isEntrySaved({ saved_to_asset_id: "x" })).toBe(true);
    expect(isEntrySaved({ saved_to_asset_id: null })).toBe(false);
    expect(isEntrySaved(null)).toBe(false);
  });

  it("isUploadedEntry detects upload derivation", () => {
    expect(isUploadedEntry({ derivation_type: "upload" })).toBe(true);
    expect(isUploadedEntry({ derivation_type: "bg_removed" })).toBe(false);
  });
});

// ── derivationLabel ───────────────────────────────────────────────────────

describe("derivationLabel", () => {
  it("maps every documented derivation type", () => {
    for (const t of DERIVATION_TYPES) {
      const label = derivationLabel(t);
      expect(typeof label).toBe("string");
      expect(label.length).toBeGreaterThan(0);
    }
  });

  it("falls back to the input for unknown types", () => {
    expect(derivationLabel("future_type")).toBe("future_type");
    expect(derivationLabel(null)).toBe("Generated image");
  });
});
