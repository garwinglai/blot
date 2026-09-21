import { describe, it, expect, vi } from "vitest";

/**
 * The bug these cover, stated once so nobody quietly undoes the fix.
 *
 * Every site that resolves an ad's asset_id used to gate its skeleton on
 * `useAssets().isLoading`. SWR sets that true "if and only if there is no cached data"
 * (its own comment, verbatim, in swr 2.3.7). The workspace shell mounts the chat panel
 * unconditionally and that calls `useAssets()`, so the library is fetched once on page
 * load and the flag is false for the rest of the session. The skeleton branch was
 * therefore unreachable, and an ad whose asset row had not been refetched rendered as
 * an ad with NO image.
 *
 * Live 2026-09-10: a campaign built two ads, both with real generated images, and every
 * placement preview read "No 1/1 asset — Drop a 1:1 or 4:5 asset on this ad" until the
 * 60s dedupe lapsed or the page was reloaded.
 *
 * ⚠️ The signature IS the fix. There is deliberately no fetch state in it.
 */

vi.mock("../useAssets", () => ({ revalidateAssets: vi.fn(() => Promise.resolve()) }));

const { unresolvedAssetIds, useResolveAssetIds, MISSING_AFTER_MS } = await import("../useResolveAssetIds");

describe("unresolvedAssetIds", () => {
  it("calls an ad with an id we have no row for UNRESOLVED", () => {
    // The exact live case: the ad carries a fresh id, the cached library predates it.
    expect(unresolvedAssetIds(["new-asset"], [{ id: "old-asset", url: "u" }])).toEqual(["new-asset"]);
  });

  it("calls an ad with no id at all EMPTY", () => {
    // ⚠️ THE ONLY CASE WHERE "Drop a 1:1 or 4:5 asset on this ad" IS TRUE. Collapsing
    // these two states is the entire defect.
    expect(unresolvedAssetIds([null], [{ id: "old", url: "u" }])).toEqual([]);
    expect(unresolvedAssetIds([undefined, null], [])).toEqual([]);
    expect(unresolvedAssetIds([], [])).toEqual([]);
  });

  it("resolves as soon as the row arrives", () => {
    expect(unresolvedAssetIds(["a1"], [{ id: "a1", url: "u" }])).toEqual([]);
  });

  it("de-duplicates, so a carousel pointing twice at one image asks once", () => {
    expect(unresolvedAssetIds(["a1", "a1", null, "a2"], [{ id: "a1", url: "u" }])).toEqual(["a2"]);
  });

  it("is unmoved by a large warm cache, which is the situation that broke it", () => {
    // The live account carries 239 assets. The cache is always warm and never contains
    // the two rows written seconds ago, which is why a fetch-level flag cannot help.
    const many = Array.from({ length: 239 }, (_, i) => ({ id: `old-${i}`, url: "u" }));
    expect(unresolvedAssetIds(["fresh"], many)).toEqual(["fresh"]);
  });

  it("does not call a row with no signed url resolved", () => {
    /**
     * ⚠️ THE SECOND BUG, AND THE ONE A ROW-IDENTITY CHECK WOULD MISS ENTIRELY.
     * /api/assets signs storage paths in batch and sets `url: fullMap.get(path) || null`,
     * so a row whose signing missed arrives present but undrawable. hasPreviewableMedia
     * is `Boolean(asset?.url)`, so the preview would show its empty state forever while
     * this hook insisted the asset was already in hand and never asked for a refresh.
     */
    expect(unresolvedAssetIds(["a1"], [{ id: "a1", url: null }])).toEqual(["a1"]);
    expect(unresolvedAssetIds(["a1"], [{ id: "a1", url: "" }])).toEqual(["a1"]);
    expect(unresolvedAssetIds(["a1"], [{ id: "a1", url: "https://x/a1.png" }])).toEqual([]);
  });

  it("survives malformed rows instead of throwing inside a render", () => {
    expect(unresolvedAssetIds(["a1"], [null, {}, { id: null }, { id: "a1", url: "u" }])).toEqual([]);
    expect(unresolvedAssetIds(["a1"], null)).toEqual(["a1"]);
    expect(unresolvedAssetIds(null, null)).toEqual([]);
  });
});

describe("the hook's contract", () => {
  it("takes ids and rows and no fetch state", () => {
    // ⚠️ If an isLoading / isValidating argument ever reappears here, the dead-branch
    // bug is back. Two parameters, both data.
    expect(typeof useResolveAssetIds).toBe("function");
    expect(useResolveAssetIds.length).toBe(2);
  });

  it("can give up, so a deleted asset cannot spin a skeleton forever", () => {
    // DELETE /api/assets removes the row and never unbinds the id from
    // creative_cohort_drafts.creatives[].asset_id, so an id that can NEVER resolve is
    // reachable. Bounded, and long enough to cover a refetch on a slow connection.
    expect(MISSING_AFTER_MS).toBeGreaterThanOrEqual(5_000);
    expect(MISSING_AFTER_MS).toBeLessThanOrEqual(30_000);
  });
});
