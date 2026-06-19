import { describe, it, expect } from "vitest";
import {
  normalizeCopyInput,
  normalizeAssetVariants,
  applyBind,
  resolveBindTarget,
  deriveStatus,
  makeBlankCreative,
  seedCreatives,
} from "../cohortDraftShape";

const ASSET_A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const ASSET_B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const ASSET_C = "cccccccc-cccc-cccc-cccc-cccccccccccc";

const fullBind = {
  angle: { label: "Won't leak on floors", framework: "HPPA" },
  asset_id: ASSET_A,
  copy: {
    primary_texts: ["One washable pad beats a year of disposables."],
    headlines: ["Stop the leaks on hardwood"],
  },
  cta: "SHOP_NOW",
};

// ── normalizeCopyInput ───────────────────────────────────────────────────

describe("normalizeCopyInput", () => {
  it("coerces plain strings into { text, length }", () => {
    const out = normalizeCopyInput({
      primary_texts: ["Hello world"],
      headlines: ["Hi"],
    });
    expect(out.primary_texts).toEqual([{ text: "Hello world", length: 11 }]);
    expect(out.headlines).toEqual([{ text: "Hi", length: 2 }]);
    expect(out.descriptions).toEqual([]);
  });

  it("accepts { text } objects and recomputes length from trimmed text", () => {
    const out = normalizeCopyInput({ headlines: [{ text: "  spaced  " }] });
    expect(out.headlines).toEqual([{ text: "spaced", length: 6 }]);
  });

  it("drops empty / whitespace-only entries", () => {
    const out = normalizeCopyInput({
      primary_texts: ["", "   ", "real"],
      headlines: [null, undefined],
    });
    expect(out.primary_texts).toEqual([{ text: "real", length: 4 }]);
    expect(out.headlines).toEqual([]);
  });

  it("returns empty slots for null / missing copy", () => {
    expect(normalizeCopyInput(null)).toEqual({
      primary_texts: [],
      headlines: [],
      descriptions: [],
    });
  });
});

// ── applyBind ────────────────────────────────────────────────────────────

describe("applyBind", () => {
  it("lands a whole payload as complete in one call", () => {
    const box = makeBlankCreative({ ad_index: 0 });
    const next = applyBind(box, fullBind);
    expect(next.asset_id).toBe(ASSET_A);
    expect(next.angle.label).toBe("Won't leak on floors");
    expect(next.cta).toBe("SHOP_NOW");
    expect(next.copy.primary_texts[0]).toEqual({
      text: "One washable pad beats a year of disposables.",
      length: 45,
    });
    expect(next.status).toBe("complete");
  });

  it("re-derives in_progress when copy is missing", () => {
    const box = makeBlankCreative({ ad_index: 0 });
    const next = applyBind(box, { angle: fullBind.angle, asset_id: ASSET_A, cta: "SHOP_NOW" });
    expect(next.status).toBe("in_progress");
  });

  it("preserves fields not present in the bind payload", () => {
    const box = { ...makeBlankCreative({ ad_index: 0 }), landing_url: "https://keep.me" };
    const next = applyBind(box, { asset_id: ASSET_A });
    expect(next.landing_url).toBe("https://keep.me");
    expect(next.asset_id).toBe(ASSET_A);
  });

  it("does not mutate the input box", () => {
    const box = makeBlankCreative({ ad_index: 0 });
    applyBind(box, fullBind);
    expect(box.asset_id).toBeNull();
    expect(box.status).toBe("empty");
  });

  it("returns the creative untouched when bind is null", () => {
    const box = makeBlankCreative({ ad_index: 0 });
    expect(applyBind(box, null)).toBe(box);
  });
});

// ── normalizeAssetVariants ───────────────────────────────────────────────

describe("normalizeAssetVariants", () => {
  it("keeps only canonical aspect keys with valid uuids + rounded dims", () => {
    const out = normalizeAssetVariants({
      "1:1": { asset_id: ASSET_A, width: 1024.4, height: 1024 },
      "4:5": { asset_id: ASSET_B, width: 1024, height: 1280 },
      "9:16": { asset_id: ASSET_C, width: 1024, height: 1820 },
      "16:9": { asset_id: ASSET_A }, // not a creative aspect — dropped
    });
    expect(Object.keys(out)).toEqual(["1:1", "4:5", "9:16"]);
    expect(out["1:1"]).toEqual({ asset_id: ASSET_A, width: 1024, height: 1024 });
    expect(out["9:16"].height).toBe(1820);
  });

  it("drops entries with a missing or malformed asset_id", () => {
    const out = normalizeAssetVariants({
      "1:1": { asset_id: ASSET_A },
      "4:5": { asset_id: "not-a-uuid" },
      "9:16": { width: 100, height: 200 },
    });
    expect(Object.keys(out)).toEqual(["1:1"]);
    expect(out["1:1"]).toEqual({ asset_id: ASSET_A, width: null, height: null });
  });

  it("returns null when nothing valid survives", () => {
    expect(normalizeAssetVariants({ "4:5": { asset_id: "x" } })).toBeNull();
    expect(normalizeAssetVariants(null)).toBeNull();
    expect(normalizeAssetVariants("nope")).toBeNull();
  });
});

// ── applyBind with asset_variants ────────────────────────────────────────

describe("applyBind — multi-ratio variants", () => {
  const variantBind = {
    angle: fullBind.angle,
    copy: fullBind.copy,
    cta: "SHOP_NOW",
    asset_variants: {
      "1:1": { asset_id: ASSET_A, width: 1024, height: 1024 },
      "4:5": { asset_id: ASSET_B, width: 1024, height: 1280 },
      "9:16": { asset_id: ASSET_C, width: 1024, height: 1820 },
    },
  };

  it("derives the primary asset_id from the 1:1 variant", () => {
    const next = applyBind(makeBlankCreative({ ad_index: 0 }), variantBind);
    expect(next.asset_id).toBe(ASSET_A);
    expect(Object.keys(next.asset_variants)).toEqual(["1:1", "4:5", "9:16"]);
    expect(next.status).toBe("complete");
  });

  it("falls back to an explicit asset_id, then the first variant, for the primary", () => {
    const noSquare = {
      asset_variants: {
        "4:5": { asset_id: ASSET_B, width: 1024, height: 1280 },
      },
    };
    // explicit asset_id wins when there's no 1:1
    const withExplicit = applyBind(makeBlankCreative({ ad_index: 0 }), {
      ...noSquare,
      asset_id: ASSET_C,
    });
    expect(withExplicit.asset_id).toBe(ASSET_C);
    // otherwise the first available variant
    const withoutExplicit = applyBind(makeBlankCreative({ ad_index: 1 }), noSquare);
    expect(withoutExplicit.asset_id).toBe(ASSET_B);
  });

  it("ignores a malformed variant map and leaves the box assetless", () => {
    const next = applyBind(makeBlankCreative({ ad_index: 0 }), {
      asset_variants: { "1:1": { asset_id: "bad" } },
    });
    expect(next.asset_id).toBeNull();
    expect(next.asset_variants).toBeNull();
  });
});

// ── resolveBindTarget ────────────────────────────────────────────────────

describe("resolveBindTarget", () => {
  it("honors an explicit ad_index", () => {
    const creatives = seedCreatives([{ count: 3, role: "cold" }]);
    expect(resolveBindTarget(creatives, { ad_index: 2 })).toBe(2);
  });

  it("returns -1 for an ad_index that isn't in the draft", () => {
    const creatives = seedCreatives([{ count: 2, role: "cold" }]);
    expect(resolveBindTarget(creatives, { ad_index: 9 })).toBe(-1);
  });

  it("prefers an open box already tagged with the same angle label", () => {
    const creatives = seedCreatives([{ count: 3, role: "cold" }]);
    // tag box 1 with the angle, leave it incomplete (no asset/copy yet)
    creatives[1] = { ...creatives[1], angle: { label: "Cheaper than disposables" } };
    const idx = resolveBindTarget(creatives, {
      angle: { label: "cheaper than disposables" }, // case-insensitive
    });
    expect(idx).toBe(1);
  });

  it("falls back to the first non-complete box when no angle match", () => {
    const creatives = seedCreatives([{ count: 3, role: "cold" }]);
    creatives[0] = applyBind(creatives[0], fullBind); // box 0 now complete
    expect(deriveStatus(creatives[0])).toBe("complete");
    expect(resolveBindTarget(creatives, {})).toBe(1);
  });

  it("skips complete boxes even when the angle matches", () => {
    const creatives = seedCreatives([{ count: 2, role: "cold" }]);
    creatives[0] = applyBind(creatives[0], fullBind); // complete, angle "Won't leak on floors"
    const idx = resolveBindTarget(creatives, { angle: { label: "Won't leak on floors" } });
    expect(idx).toBe(1); // not 0 — it's full
  });

  it("returns -1 when every box is complete", () => {
    const creatives = seedCreatives([{ count: 2, role: "cold" }]);
    creatives[0] = applyBind(creatives[0], fullBind);
    creatives[1] = applyBind(creatives[1], { ...fullBind, asset_id: ASSET_B });
    expect(resolveBindTarget(creatives, {})).toBe(-1);
  });

  it("returns -1 on an empty creatives array", () => {
    expect(resolveBindTarget([], {})).toBe(-1);
  });
});
