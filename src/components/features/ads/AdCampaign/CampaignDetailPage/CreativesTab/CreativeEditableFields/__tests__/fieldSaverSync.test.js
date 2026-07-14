import { describe, it, expect } from "vitest";
import { valuesEqual, shouldSettleFlush } from "../fieldSaverSync";

describe("valuesEqual", () => {
  it("compares primitives with ===", () => {
    expect(valuesEqual("abc", "abc")).toBe(true);
    expect(valuesEqual("abc", "abcd")).toBe(false);
    expect(valuesEqual("", "")).toBe(true);
    expect(valuesEqual(null, null)).toBe(true);
    expect(valuesEqual(null, "")).toBe(false);
  });

  it("compares the copy payload structurally", () => {
    const a = { primary_texts: [{ text: "hi", length: 2 }], headlines: [], descriptions: [] };
    const b = { primary_texts: [{ text: "hi", length: 2 }], headlines: [], descriptions: [] };
    const c = { primary_texts: [{ text: "hey", length: 3 }], headlines: [], descriptions: [] };
    expect(valuesEqual(a, b)).toBe(true);
    expect(valuesEqual(a, c)).toBe(false);
  });
});

describe("shouldSettleFlush", () => {
  it("settles when latest and the value is unchanged since we sent it", () => {
    expect(shouldSettleFlush({ responseSeq: 3, latestSeq: 3, sentValue: "abcd", currentValue: "abcd" })).toBe(true);
  });

  it("does NOT settle when the user typed more while the PATCH was in flight", () => {
    // Sent "abcd", user has since typed "abcde" — settling would revert the 'e'.
    expect(shouldSettleFlush({ responseSeq: 3, latestSeq: 3, sentValue: "abcd", currentValue: "abcde" })).toBe(false);
  });

  it("does NOT settle a superseded (out-of-order) response", () => {
    // This response is seq 2 but seq 3 already started — drop it even if values match.
    expect(shouldSettleFlush({ responseSeq: 2, latestSeq: 3, sentValue: "abc", currentValue: "abc" })).toBe(false);
  });

  it("handles the copy object payload", () => {
    const sent = { primary_texts: [{ text: "Toss it", length: 7 }], headlines: [], descriptions: [] };
    const same = { primary_texts: [{ text: "Toss it", length: 7 }], headlines: [], descriptions: [] };
    const newer = { primary_texts: [{ text: "Toss it in", length: 10 }], headlines: [], descriptions: [] };
    expect(shouldSettleFlush({ responseSeq: 1, latestSeq: 1, sentValue: sent, currentValue: same })).toBe(true);
    expect(shouldSettleFlush({ responseSeq: 1, latestSeq: 1, sentValue: sent, currentValue: newer })).toBe(false);
  });
});
