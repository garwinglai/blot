import { describe, it, expect } from "vitest";
import { readRowBaseline, findRowConflicts } from "../rowBaseline";

const creative = {
  cta: "GET_OFFER",
  asset_id: "asset-1",
  copy: {
    headlines: [{ text: "The pee pad you won't hide" }],
    primary_texts: [{ text: "Your floor deserves better." }],
    descriptions: [],
  },
  cards: [{ asset_id: "c1" }, { asset_id: "c2" }],
};

describe("readRowBaseline", () => {
  it("projects each row into the vocabulary a proposal talks in", () => {
    expect(readRowBaseline(creative, "copy")).toEqual({
      headline: "The pee pad you won't hide",
      primary_text: "Your floor deserves better.",
      description: "",
    });
    expect(readRowBaseline(creative, "cta")).toBe("GET_OFFER");
    expect(readRowBaseline(creative, "asset")).toBe("asset-1");
    expect(readRowBaseline(creative, "cards")).toEqual(["c1", "c2"]);
  });
});

describe("findRowConflicts", () => {
  it("passes an unguarded write through", () => {
    expect(findRowConflicts(creative, "copy", undefined)).toEqual([]);
  });

  it("passes when the baseline still matches, ignoring whitespace", () => {
    expect(findRowConflicts(creative, "copy", { headline: "  The pee pad you won't hide " })).toEqual([]);
    expect(findRowConflicts(creative, "cta", "GET_OFFER")).toEqual([]);
    expect(findRowConflicts(creative, "cards", ["c1", "c2"])).toEqual([]);
  });

  it("reports only the fields the caller named", () => {
    // A proposal that touched the headline must not 409 because the user edited
    // the description — that precision is the point of a per-field baseline.
    const conflicts = findRowConflicts(creative, "copy", {
      headline: "Something the ad no longer says",
    });
    expect(conflicts).toEqual([
      { field: "headline", expected: "Something the ad no longer says", actual: "The pee pad you won't hide" },
    ]);
  });

  it("does not flag a field the caller never mentioned", () => {
    expect(findRowConflicts(creative, "copy", { primary_text: "Your floor deserves better." })).toEqual([]);
  });

  it("treats a null baseline as a real claim, not a missing one", () => {
    // "This ad had no image when I drafted this" must still be checked, or a
    // proposal built on an empty box would overwrite an image added since.
    expect(findRowConflicts(creative, "asset", null)).toHaveLength(1);
    expect(findRowConflicts({ asset_id: null }, "asset", null)).toEqual([]);
  });

  it("flags a reordered or resized carousel", () => {
    expect(findRowConflicts(creative, "cards", ["c2", "c1"])).toHaveLength(1);
    expect(findRowConflicts(creative, "cards", ["c1"])).toHaveLength(1);
  });
});
