// Dogfood 2026-10-30: an ad with a picture showed "+ Asset" because the cached library had no row for it.
import { describe, it, expect } from "vitest";
import { assetRowState } from "../useAssetRowFetch";

describe("an ad's picture on its way to the editor", () => {
  it("loads while the library is read, and again once for a picture made after it", () => {
    expect(assetRowState({ assetId: "a1", present: false, libraryLoading: true, refetched: false })).toBe("loading");
    expect(assetRowState({ assetId: "a1", present: false, libraryLoading: false, refetched: false })).toBe("loading");
  });

  it("is ready when the row is here or no picture is set, and missing only after the re-read", () => {
    expect(assetRowState({ assetId: "a1", present: true, libraryLoading: false, refetched: false })).toBe("ready");
    expect(assetRowState({ assetId: null, present: false, libraryLoading: false, refetched: false })).toBe("ready");
    expect(assetRowState({ assetId: "a1", present: false, libraryLoading: false, refetched: true })).toBe("missing");
  });
});
