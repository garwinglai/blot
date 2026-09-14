import { describe, it, expect } from "vitest";
import {
  slimAngle,
  copyFromGeneratedAd,
  copyForBox,
  buildCreativeContext,
} from "../buildCreativeContext";

const PLAN_ID = "11111111-1111-1111-1111-111111111111";

const fullAngle = {
  label: "Won't leak on floors",
  framework: "HPPA",
  awareness: "problem_aware",
  angle_strategy: "pain",
  headline_strategy: "number_anchor",
  body_framework: "HPPA",
  buyer_reason: "it actually stops leaks on hardwood",
  extra_noise: "drop me", // not in the allowlist
};

const generated = {
  primary_text: "  One washable pad beats a year of disposables.  ",
  headline: "Stop the leaks on hardwood",
  description: "30-day guarantee",
  cta: "SHOP_NOW",
};

// ── slimAngle ──────────────────────────────────────────────────────────────

describe("slimAngle", () => {
  it("keeps the strategy fields and drops unknown keys", () => {
    const out = slimAngle(fullAngle);
    expect(out).toEqual({
      label: "Won't leak on floors",
      framework: "HPPA",
      awareness: "problem_aware",
      angle_strategy: "pain",
      headline_strategy: "number_anchor",
      body_framework: "HPPA",
      buyer_reason: "it actually stops leaks on hardwood",
    });
    expect(out).not.toHaveProperty("extra_noise");
  });

  it("returns null for null / non-object", () => {
    expect(slimAngle(null)).toBeNull();
    expect(slimAngle("nope")).toBeNull();
  });

  it("returns null when neither label nor framework is present", () => {
    expect(slimAngle({ awareness: "problem_aware" })).toBeNull();
  });

  it("keeps an angle that has only a label", () => {
    expect(slimAngle({ label: "Cheaper than disposables" })).toEqual({
      label: "Cheaper than disposables",
    });
  });
});

// ── copyFromGeneratedAd ─────────────────────────────────────────────────────

describe("copyFromGeneratedAd", () => {
  it("maps trimmed copy into { text, length } slots", () => {
    const out = copyFromGeneratedAd(generated);
    expect(out.primary_texts).toEqual([
      { text: "One washable pad beats a year of disposables.", length: 45 },
    ]);
    expect(out.headlines).toEqual([{ text: "Stop the leaks on hardwood", length: 26 }]);
    expect(out.descriptions).toEqual([{ text: "30-day guarantee", length: 16 }]);
  });

  it("omits empty slots without crashing", () => {
    const out = copyFromGeneratedAd({ primary_text: "hi", headline: "", cta: "SHOP_NOW" });
    expect(out.primary_texts).toEqual([{ text: "hi", length: 2 }]);
    expect(out.headlines).toEqual([]);
    expect(out.descriptions).toEqual([]);
  });

  it("returns all-empty slots for a null payload", () => {
    expect(copyFromGeneratedAd(null)).toEqual({
      primary_texts: [],
      headlines: [],
      descriptions: [],
    });
  });
});

// ── copyForBox ─────────────────────────────────────────────────────────────

describe("copyForBox", () => {
  const withAlternates = {
    ...generated,
    primary_text_alternates: ["Disposables cost you more every single month than one washable pad."],
    headline_alternates: ["Hardwood stays dry"],
  };
  const agreedBox = {
    ad_index: 0,
    agreed_copy: { primary_text: "  The pad your floors were waiting for.  ", headline: "Dry floors, every night" },
  };

  it("ships the agreed primary text and headline word for word, with no rewrites", () => {
    const out = copyForBox(withAlternates, agreedBox);
    expect(out.primary_texts).toEqual([{ text: "The pad your floors were waiting for.", length: 37 }]);
    expect(out.headlines).toEqual([{ text: "Dry floors, every night", length: 23 }]);
  });

  it("keeps the generated description", () => {
    expect(copyForBox(withAlternates, agreedBox).descriptions).toEqual([{ text: "30-day guarantee", length: 16 }]);
  });

  it("overrides only the agreed fields that have words", () => {
    const out = copyForBox(generated, { agreed_copy: { primary_text: "Agreed body", headline: "  " } });
    expect(out.primary_texts).toEqual([{ text: "Agreed body", length: 11 }]);
    expect(out.headlines).toEqual([{ text: "Stop the leaks on hardwood", length: 26 }]);
  });

  it("binds exactly what copyFromGeneratedAd would for a box with no agreed copy", () => {
    const opts = { agreedHook: "One washable pad" };
    expect(copyForBox(withAlternates, { ad_index: 1 }, opts)).toEqual(copyFromGeneratedAd(withAlternates, opts));
    expect(copyForBox(null, null)).toEqual(copyFromGeneratedAd(null));
  });
});

// ── buildCreativeContext ────────────────────────────────────────────────────

describe("buildCreativeContext", () => {
  it("assembles a complete context with an explicit ad_index", () => {
    const ctx = buildCreativeContext({
      planId: PLAN_ID,
      adIndex: 2,
      angle: fullAngle,
      generated,
    });
    expect(ctx.plan_id).toBe(PLAN_ID);
    expect(ctx.ad_index).toBe(2);
    expect(ctx.angle.label).toBe("Won't leak on floors");
    expect(ctx.cta).toBe("SHOP_NOW");
    expect(ctx.copy.headlines[0].text).toBe("Stop the leaks on hardwood");
  });

  it("normalizes a missing ad_index to null (bind auto-picks)", () => {
    const ctx = buildCreativeContext({ planId: PLAN_ID, adIndex: undefined, angle: fullAngle, generated });
    expect(ctx.ad_index).toBeNull();
  });

  it("normalizes a non-integer ad_index to null", () => {
    const ctx = buildCreativeContext({ planId: PLAN_ID, adIndex: 1.5, angle: fullAngle, generated });
    expect(ctx.ad_index).toBeNull();
  });

  it("carries cta as null when the model omitted it", () => {
    const ctx = buildCreativeContext({
      planId: PLAN_ID,
      adIndex: 0,
      angle: fullAngle,
      generated: { primary_text: "hi", headline: "yo" },
    });
    expect(ctx.cta).toBeNull();
  });
});
