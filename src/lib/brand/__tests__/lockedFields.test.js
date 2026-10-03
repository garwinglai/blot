import { describe, it, expect } from "vitest";
import {
  normalizeLocks, isLocked, toggleLock, isItemLocked, toggleItemLock,
  clampLocks, mergeLockedValueProps, LOCKABLE_FIELDS,
  isFactLocked, isFactKindLocked, toggleFactKindLock, toggleFactLock,
} from "../lockedFields";

describe("normalizeLocks", () => {
  it("reads a missing or malformed value as nothing locked", () => {
    for (const raw of [undefined, null, "x", [], 3, { fields: "no" }]) {
      expect(normalizeLocks(raw)).toEqual({ fields: [], value_props: [], fact_kinds: [], facts: [] });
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
    expect(out).toEqual({ fields: ["logo"], value_props: ["a"], fact_kinds: [], facts: [] });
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

describe("fact locks", () => {
  it("keeps only known kinds and string ids", () => {
    const n = normalizeLocks({ fact_kinds: ["proof", "made_up", "proof"], facts: ["a", 3, "", "a"] });
    expect(n.fact_kinds).toEqual(["proof"]);
    expect(n.facts).toEqual(["a"]);
  });

  it("keeps a fact when its section or the row itself is locked", () => {
    const locks = { fact_kinds: ["proof"], facts: ["f2"] };
    expect(isFactLocked(locks, { id: "f1", kind: "proof" })).toBe(true);
    expect(isFactLocked(locks, { id: "f2", kind: "detail" })).toBe(true);
    expect(isFactLocked(locks, { id: "f3", kind: "detail" })).toBe(false);
  });

  it("toggles a section and a row on and off", () => {
    const on = toggleFactKindLock(null, "voice_not_a_kind");
    expect(on.fact_kinds).toEqual([]);
    const kind = toggleFactKindLock(null, "brand_words");
    expect(isFactKindLocked(kind, "brand_words")).toBe(true);
    expect(isFactKindLocked(toggleFactKindLock(kind, "brand_words"), "brand_words")).toBe(false);
    const row = toggleFactLock(kind, "f9");
    expect(row).toMatchObject({ fact_kinds: ["brand_words"], facts: ["f9"] });
    expect(toggleFactLock(row, "f9").facts).toEqual([]);
  });

  it("survives a save clamp", () => {
    expect(clampLocks({ fields: [], fact_kinds: ["proof"], facts: ["f1"] }, [])).toMatchObject({ fact_kinds: ["proof"], facts: ["f1"] });
  });
});
