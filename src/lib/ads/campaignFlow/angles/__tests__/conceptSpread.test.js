import { describe, it, expect } from "vitest";
import { checkConceptSpread, checkRepeatedLines } from "../conceptSpread";
import { appendToMenu } from "../menuPicks";

const c = (id, angleIndex, picture) => ({ id, angle_index: angleIndex, angle: `A${angleIndex}`, hook: id, idea: "i", tags: { picture } });

/**
 * ⚠️ OWNER CALL 2026-09-29 (META'S ANDROMEDA): ads that look alike share one slot, so a set
 * with the same picture twice is fewer tests than it looks.
 */
describe("checkConceptSpread", () => {
  it("refuses two concepts of one angle with the same picture", () => {
    expect(checkConceptSpread([c("1a", 0, "contrast"), c("1b", 0, "contrast")])[0]).toMatch(/1a and 1b .* same picture/);
    expect(checkConceptSpread([c("1a", 0, "contrast"), c("1b", 0, "before_after")])).toEqual([]);
  });

  it("refuses top picks that share a picture, only while there are layouts to go round", () => {
    const set = [c("1a", 0, "contrast"), c("2a", 1, "contrast")];
    expect(checkConceptSpread(set, set)[0]).toMatch(/recommended picks 1a and 2a/);
    expect(checkConceptSpread(set, [set[0]])).toEqual([]);
  });
});

describe("appendToMenu", () => {
  const options = [{ label: "One" }, { label: "Two" }];
  const concepts = [c("1", 0, "contrast"), c("2", 0, "before_after"), c("3", 1, "contrast")];

  it("keeps every id already up and numbers the new ones after them", () => {
    const out = appendToMenu({
      options, concepts,
      newAngles: [{ label: "Three" }],
      newConcepts: [{ angle: "One", hook: "h1", idea: "i" }, { angle: "Three", hook: "h3", idea: "i" }],
    });
    expect(out.concepts.slice(0, 3).map((x) => x.id)).toEqual(["1", "2", "3"]);
    expect(out.added.map((x) => x.id)).toEqual(["4", "5"]);
    expect(out.options.map((o) => o.label)).toEqual(["One", "Two", "Three"]);
  });

  it("names an angle that is on neither list", () => {
    expect(appendToMenu({ options, concepts, newConcepts: [{ angle: "Nope", hook: "h", idea: "i" }] }).unknown).toEqual(["Nope"]);
  });
});

/**
 * ⚠️ DOGFOOD 2026-09-29: the second "Generate more" re-sent five lines the first had added,
 * word for word, and the checklist grew repeats.
 */
describe("checkRepeatedLines", () => {
  const up = [{ id: "13", hook: "Your first campaign, live before your coffee's cold." }];

  it("refuses a new line already on the menu, however it is punctuated", () => {
    const errors = checkRepeatedLines(up, [{ id: "18", hook: "Your first campaign live before your coffee's cold" }]);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("18 repeats 13");
  });

  it("refuses two new lines that repeat each other, and passes fresh ones", () => {
    expect(checkRepeatedLines(up, [{ id: "18", hook: "A" }, { id: "19", hook: "a." }])).toHaveLength(1);
    expect(checkRepeatedLines(up, [{ id: "18", hook: "A" }, { id: "19", hook: "B" }])).toEqual([]);
  });
});
