import { describe, it, expect } from "vitest";
import {
  COMPETITOR_DIR,
  isCompetitorReference,
  excludeCompetitorReferences,
  competitorPathPattern,
} from "../competitorReference";

/**
 * ⚠️ THIS IS SOMEONE ELSE'S AD. Favouriting a research card mirrors it into the
 * asset library so it is taggable in chat, which also puts it one click from the
 * ad-creative picker. Pushing a competitor's creative to Meta under your own page
 * is a trademark and policy problem, so every surface that binds an asset to an
 * ad filters on this predicate.
 *
 * The marker is the STORAGE PATH, not an asset_category: a CHECK constraint on
 * that column allows only logo/product/screenshot/hero/lifestyle/general, and
 * widening it is a schema change. Research creative is the only thing written
 * under <user>/competitor/, by one function that builds the path from
 * COMPETITOR_DIR, so the writer and this check cannot drift.
 */
describe("isCompetitorReference", () => {
  it("recognises a saved competitor ad by where it is stored", () => {
    expect(isCompetitorReference({ storage_path: `user-1/${COMPETITOR_DIR}/12345.jpg` })).toBe(true);
  });

  // Some consumers see the raw row, some a transformed one. Missing one casing
  // is a silent hole.
  it("recognises it through a camelCase shape too", () => {
    expect(isCompetitorReference({ storagePath: `user-1/${COMPETITOR_DIR}/12345.jpg` })).toBe(true);
  });

  it("leaves the owner's own uploads alone", () => {
    for (const path of [
      "user-1/1778016156926_Product_LeoBed.jpg",
      "user-1/generated/abc.png",
      "user-1/logo.png",
      null,
      undefined,
    ]) {
      expect(isCompetitorReference({ storage_path: path })).toBe(false);
    }
  });

  // "general" is a legitimate category for the owner's own files, so the
  // category must NOT be what decides this.
  it("does not treat the owner's own 'general' asset as competitor creative", () => {
    expect(isCompetitorReference({ asset_category: "general", storage_path: "user-1/mine.jpg" })).toBe(false);
  });

  // A folder merely CONTAINING the word must not match — only the path segment.
  it("matches the path segment, not a substring of a file name", () => {
    expect(isCompetitorReference({ storage_path: "user-1/my-competitor-notes.jpg" })).toBe(false);
  });

  it("is safe on null", () => {
    expect(isCompetitorReference(null)).toBe(false);
    expect(isCompetitorReference(undefined)).toBe(false);
  });
});

describe("excludeCompetitorReferences", () => {
  it("drops competitor ads and keeps everything else", () => {
    const list = [
      { id: "own-1", storage_path: "user-1/product.jpg" },
      { id: "comp-1", storage_path: `user-1/${COMPETITOR_DIR}/1.jpg` },
      { id: "own-2", storagePath: "user-1/lifestyle.jpg" },
      { id: "comp-2", storagePath: `user-1/${COMPETITOR_DIR}/2.jpg` },
    ];
    expect(excludeCompetitorReferences(list).map((a) => a.id)).toEqual(["own-1", "own-2"]);
  });

  it("returns an array for non-array input rather than throwing", () => {
    expect(excludeCompetitorReferences(null)).toEqual([]);
    expect(excludeCompetitorReferences(undefined)).toEqual([]);
  });
});

/**
 * The marker has to be something the owner cannot toggle off. A storage path is
 * not user-editable, which is the other reason to prefer it over a category the
 * PATCH /api/assets/category endpoint could rewrite.
 */
describe("competitorPathPattern", () => {
  it("scopes the like pattern to one user's competitor folder", () => {
    expect(competitorPathPattern("user-1")).toBe(`user-1/${COMPETITOR_DIR}/%`);
  });

  // The writer must build paths this pattern actually matches.
  it("matches what storeCreativeThumbnail writes", async () => {
    const { readFileSync } = await import("fs");
    const store = readFileSync("src/lib/research/thumbnailStore.js", "utf8");
    expect(store).toContain("${userId}/${COMPETITOR_DIR}/");
  });
});
