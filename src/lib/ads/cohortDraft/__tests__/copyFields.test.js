import { describe, it, expect } from "vitest";
import {
  copyTexts, copyAlternates, withCopyAt, withoutCopyAt, withNewCopyVariant, COPY_ARRAY,
} from "../copyFields";

const slot = (text) => ({ text, length: text.length });
const copy = () => ({
  primary_texts: [slot("Lead body"), slot("Second body"), slot("Third body")],
  headlines: [slot("Lead headline"), slot("Second headline")],
  descriptions: [slot("A description")],
});

describe("reading", () => {
  it("lists every wording, lead first", () => {
    expect(copyTexts(copy(), "headline")).toEqual(["Lead headline", "Second headline"]);
  });

  it("separates the lead from the ones Meta rotates in", () => {
    expect(copyAlternates(copy(), "primary_text")).toEqual(["Second body", "Third body"]);
  });

  it("survives a creative with no copy at all", () => {
    expect(copyTexts(null, "headline")).toEqual([]);
    expect(copyTexts({}, "headline")).toEqual([]);
    expect(copyAlternates({ headlines: "not an array" }, "headline")).toEqual([]);
  });
});

/**
 * ⚠️ THE REGRESSION THIS FILE EXISTS FOR. Every editor field used to rebuild its
 * array from a single string, and the API's mergeCopy REPLACES a sub-array. One
 * keystroke in the headline box would delete the other four wordings Meta was
 * rotating between — silently, with no undo, and with nothing on screen that had
 * ever shown they were there.
 */
describe("editing one wording", () => {
  it("does not delete the other wordings of the same field", () => {
    const next = withCopyAt(copy(), "headline", 0, "Edited headline");
    expect(copyTexts(next, "headline")).toEqual(["Edited headline", "Second headline"]);
  });

  it("does not touch the other fields", () => {
    const next = withCopyAt(copy(), "headline", 0, "Edited headline");
    expect(copyTexts(next, "primary_text")).toEqual(["Lead body", "Second body", "Third body"]);
    expect(copyTexts(next, "description")).toEqual(["A description"]);
  });

  it("edits an alternate in place", () => {
    const next = withCopyAt(copy(), "primary_text", 2, "Rewritten third");
    expect(copyTexts(next, "primary_text")).toEqual(["Lead body", "Second body", "Rewritten third"]);
  });

  it("keeps length in step with the text, since Meta's caps are counted on it", () => {
    const next = withCopyAt(copy(), "headline", 1, "Longer second headline");
    expect(next.headlines[1]).toEqual({ text: "Longer second headline", length: 22 });
  });

  it("starts the list when the field was empty", () => {
    const next = withCopyAt({}, "headline", 0, "First headline");
    expect(copyTexts(next, "headline")).toEqual(["First headline"]);
  });

  it("ignores a field it does not own", () => {
    const before = copy();
    expect(withCopyAt(before, "cta", 0, "SHOP_NOW")).toBe(before);
  });
});

describe("clearing", () => {
  it("clears the whole field when the lead is emptied, because the ad needs one", () => {
    const next = withCopyAt(copy(), "headline", 0, "  ");
    expect(copyTexts(next, "headline")).toEqual([]);
  });

  it("removes just that alternate when an alternate is emptied", () => {
    const next = withCopyAt(copy(), "primary_text", 1, "");
    expect(copyTexts(next, "primary_text")).toEqual(["Lead body", "Third body"]);
  });

  it("drops an alternate on request", () => {
    expect(copyTexts(withoutCopyAt(copy(), "primary_text", 2), "primary_text"))
      .toEqual(["Lead body", "Second body"]);
  });

  it("refuses to drop the lead", () => {
    const before = copy();
    expect(withoutCopyAt(before, "headline", 0)).toBe(before);
  });
});

describe("adding", () => {
  it("appends a blank for the user to type into", () => {
    expect(copyTexts(withNewCopyVariant(copy(), "headline"), "headline"))
      .toEqual(["Lead headline", "Second headline", ""]);
  });

  // The control should be hidden at the cap, but a UI that forgets must not
  // build an ad Meta rejects.
  it("never goes past Meta's five", () => {
    const full = { headlines: ["a", "b", "c", "d", "e"].map(slot) };
    expect(copyTexts(withNewCopyVariant(full, "headline"), "headline")).toHaveLength(5);
  });

  it("does not offer an alternate to a field with no lead yet", () => {
    expect(copyTexts(withNewCopyVariant({}, "headline"), "headline")).toEqual([]);
  });
});

describe("COPY_ARRAY", () => {
  it("names the array each field writes into", () => {
    expect(COPY_ARRAY).toEqual({
      primary_text: "primary_texts",
      headline: "headlines",
      description: "descriptions",
    });
  });
});
