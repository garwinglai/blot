import { describe, it, expect } from "vitest";
import {
  normalizeLocks, isLocked, toggleLock, isItemLocked, toggleItemLock,
  clampLocks, mergeLockedValueProps, LOCKABLE_FIELDS,
} from "../lockedFields";

describe("normalizeLocks", () => {
  it("reads a missing or malformed value as nothing locked", () => {
    for (const raw of [undefined, null, "x", [], 3, { fields: "no" }]) {
      expect(normalizeLocks(raw)).toEqual({ fields: [], value_props: [] });
    }
  });

  it("keeps known fields once and drops unknown ones", () => {
    const n = normalizeLocks({ fields: ["industry", "industry", "tagline", "drop_table"] });
    expect(n.fields).toEqual(["industry"]);
  });

  it("dedupes item locks by their words, not their spacing or case", () => {
    const n = normalizeLocks({ value_props: [" Machine washable ", "machine  WASHABLE", "", 4] });
    expect(n.value_props).toEqual(["Machine washable"]);
  });
});

describe("toggling", () => {
  it("locks and unlocks a field", () => {
    const on = toggleLock({}, "business_description");
    expect(isLocked(on, "business_description")).toBe(true);
    expect(isLocked(toggleLock(on, "business_description"), "business_description")).toBe(false);
  });

  it("ignores a field nobody can lock", () => {
    expect(toggleLock({}, "tagline").fields).toEqual([]);
  });

  it("locks and unlocks one item", () => {
    const on = toggleItemLock(null, "No socks needed");
    expect(isItemLocked(on, "no socks needed")).toBe(true);
    expect(isItemLocked(toggleItemLock(on, "No socks needed"), "No socks needed")).toBe(false);
  });

  it("covers every field the panel shows", () => {
    expect(LOCKABLE_FIELDS).toEqual(expect.arrayContaining(["logo", "brand_colors", "value_props", "target_audience"]));
  });
});

describe("clampLocks", () => {
  it("keeps an item lock only for an item the list holds", () => {
    const out = clampLocks({ fields: ["logo", "nope"], value_props: ["A", "Gone"] }, ["a", "B"]);
    expect(out).toEqual({ fields: ["logo"], value_props: ["a"] });
  });
});

describe("mergeLockedValueProps", () => {
  const current = ["Old one", "Kept line", "Old two"];

  it("puts locked items first, then the scan's, deduped", () => {
    const locks = { value_props: ["Kept line"] };
    expect(mergeLockedValueProps(current, ["New A", "kept line", "New B"], locks))
      .toEqual(["Kept line", "New A", "New B"]);
  });

  it("keeps the whole list when the list is locked", () => {
    expect(mergeLockedValueProps(current, ["New"], { fields: ["value_props"] })).toEqual(current);
  });

  it("caps at eight like any save", () => {
    const scanned = Array.from({ length: 12 }, (_, i) => `s${i}`);
    expect(mergeLockedValueProps(current, scanned, { value_props: ["Kept line"] })).toHaveLength(8);
  });
});
