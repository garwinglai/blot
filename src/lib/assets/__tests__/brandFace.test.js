import { describe, it, expect } from "vitest";
import {
  BRAND_FACE_DIR,
  BRAND_FACE_KEY,
  MAX_FACE_ANGLES,
  brandFacePathPattern,
  isBrandFace,
  excludeBrandFaces,
  readBrandFace,
  brandFacePatch,
  withoutBrandFace,
} from "../brandFace";

const USER = "9f1e3e8e-807c-4bec-8678-4d1339812bd1";
const face = (name = "frontal.png") => ({ storage_path: `${USER}/${BRAND_FACE_DIR}/${name}` });
const product = { storage_path: `${USER}/1778016156969_Product_ElliePad.jpg` };

describe("recognising a presenter still", () => {
  it("matches a brand-face path", () => expect(isBrandFace(face())).toBe(true));
  it("does not match a product photo", () => expect(isBrandFace(product)).toBe(false));
  it("does not match a competitor reference", () =>
    expect(isBrandFace({ storage_path: `${USER}/competitor/ad.jpg` })).toBe(false));

  // A path assembled by hand one day should not slip past the filter.
  it("is case-tolerant", () =>
    expect(isBrandFace({ storage_path: `${USER}/Brand-Face/a.png` })).toBe(true));

  it("survives a missing or non-string path", () => {
    expect(isBrandFace({})).toBe(false);
    expect(isBrandFace(null)).toBe(false);
    expect(isBrandFace({ storage_path: 42 })).toBe(false);
  });

  // ⚠️ Everything in product_image_urls is rendered AS the product. A presenter
  // still that leaked in would come back printed on a pet bed.
  it("filters presenters out of an asset list", () => {
    const out = excludeBrandFaces([product, face(), face("angle-1.png")]);
    expect(out).toEqual([product]);
  });

  it("gives a SQL pattern scoped to the one user", () => {
    expect(brandFacePathPattern(USER)).toBe(`${USER}/${BRAND_FACE_DIR}/%`);
  });
});

/**
 * ⚠️ Consent is the whole point. An unconsented face must never be reused, so every
 * malformed shape has to read as "no brand face" rather than as a usable identity.
 */
describe("reading consent", () => {
  const consented = {
    campaign_defaults: {
      [BRAND_FACE_KEY]: {
        frontal_asset_id: "a1",
        angle_asset_ids: ["a2", "a3"],
        consented_at: "2026-08-11T00:00:00.000Z",
      },
    },
  };

  it("reads a consented face", () => {
    expect(readBrandFace(consented)).toEqual({
      frontal_asset_id: "a1",
      angle_asset_ids: ["a2", "a3"],
      consented_at: "2026-08-11T00:00:00.000Z",
    });
  });

  it("reads nothing when there is no profile or no defaults", () => {
    expect(readBrandFace(null)).toBeNull();
    expect(readBrandFace({})).toBeNull();
    expect(readBrandFace({ campaign_defaults: {} })).toBeNull();
  });

  // The one that matters: images saved, consent never recorded. Reuse would be
  // using someone's likeness-shaped asset they never agreed to keep.
  it("refuses a face with no consent timestamp", () => {
    expect(readBrandFace({
      campaign_defaults: { [BRAND_FACE_KEY]: { frontal_asset_id: "a1", angle_asset_ids: ["a2"] } },
    })).toBeNull();
  });

  it("refuses a consent record with no frontal image", () => {
    expect(readBrandFace({
      campaign_defaults: { [BRAND_FACE_KEY]: { angle_asset_ids: ["a2"], consented_at: "2026-08-11" } },
    })).toBeNull();
  });

  it("refuses junk in the slot rather than trusting it", () => {
    for (const raw of ["yes", true, 1, []]) {
      expect(readBrandFace({ campaign_defaults: { [BRAND_FACE_KEY]: raw } })).toBeNull();
    }
  });

  it("drops malformed angles instead of passing them to the model", () => {
    const out = readBrandFace({
      campaign_defaults: {
        [BRAND_FACE_KEY]: {
          frontal_asset_id: "a1",
          angle_asset_ids: ["a2", null, 7, "", "a1"],
          consented_at: "2026-08-11",
        },
      },
    });
    expect(out.angle_asset_ids).toEqual(["a2"]);
  });

  // Kling O1 takes a frontal plus at most 3 further angles; over that the whole
  // request is rejected, so the ceiling is enforced on read too.
  it("caps angles at the model's ceiling", () => {
    const out = readBrandFace({
      campaign_defaults: {
        [BRAND_FACE_KEY]: {
          frontal_asset_id: "a1",
          angle_asset_ids: ["a2", "a3", "a4", "a5", "a6"],
          consented_at: "2026-08-11",
        },
      },
    });
    expect(out.angle_asset_ids).toHaveLength(MAX_FACE_ANGLES);
  });
});

describe("recording and revoking consent", () => {
  it("builds a patch, not a replacement", () => {
    const patch = brandFacePatch({
      frontalAssetId: "a1",
      angleAssetIds: ["a2"],
      consentedAt: "2026-08-11T00:00:00.000Z",
    });
    // Only the one key — merging is the caller's job, so other defaults survive.
    expect(Object.keys(patch)).toEqual([BRAND_FACE_KEY]);
    expect(patch[BRAND_FACE_KEY].consented_at).toBe("2026-08-11T00:00:00.000Z");
  });

  it("refuses to record consent without the moment it was given", () => {
    expect(() => brandFacePatch({ frontalAssetId: "a1" })).toThrow(/consent/i);
  });

  it("refuses to record a face with no frontal image", () => {
    expect(() => brandFacePatch({ consentedAt: "2026-08-11" })).toThrow(/frontal/i);
  });

  it("does not let the frontal image double as an angle", () => {
    const patch = brandFacePatch({
      frontalAssetId: "a1",
      angleAssetIds: ["a1", "a2"],
      consentedAt: "2026-08-11",
    });
    expect(patch[BRAND_FACE_KEY].angle_asset_ids).toEqual(["a2"]);
  });

  it("revokes by removing the key, leaving other defaults untouched", () => {
    const next = withoutBrandFace({ [BRAND_FACE_KEY]: { frontal_asset_id: "a1" }, geo: "US" });
    expect(BRAND_FACE_KEY in next).toBe(false);
    expect(next.geo).toBe("US");
  });

  it("round-trips: a patch it wrote reads back as consented", () => {
    const patch = brandFacePatch({
      frontalAssetId: "a1",
      angleAssetIds: ["a2"],
      consentedAt: "2026-08-11T00:00:00.000Z",
    });
    expect(readBrandFace({ campaign_defaults: patch })).toEqual({
      frontal_asset_id: "a1",
      angle_asset_ids: ["a2"],
      consented_at: "2026-08-11T00:00:00.000Z",
    });
  });
});
