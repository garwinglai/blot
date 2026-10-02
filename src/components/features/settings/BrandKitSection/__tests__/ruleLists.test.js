import { describe, it, expect } from "vitest";
import { saveRule, removeRule, splitWords, saveWords, removeWord } from "../KnowsTab/ruleLists";

const a = { topic: "Pricing", reason: null };
const b = { topic: "Competitor names", reason: "Legal asked" };

describe("Off-limits list edits", () => {
  it("adds a new rule at the end", () => {
    expect(saveRule([a], b)).toEqual([a, b]);
  });

  it("edits a rule in place", () => {
    const next = { topic: "Prices or discounts", reason: "Quoted in person" };
    expect(saveRule([a, b], next, a)).toEqual([next, b]);
  });

  it("does not keep the same rule twice", () => {
    expect(saveRule([a, b], { topic: "pricing", reason: "x" })).toEqual([b, { topic: "pricing", reason: "x" }]);
    expect(saveRule([a, b], { topic: "competitor NAMES", reason: null }, a)).toEqual([{ topic: "competitor NAMES", reason: null }]);
  });

  it("removes by rule, ignoring case", () => {
    expect(removeRule([a, b], "pricing")).toEqual([b]);
  });
});

describe("Words to avoid list edits", () => {
  it("splits on commas and drops repeats", () => {
    expect(splitWords("cheap, Cheap , free,")).toEqual(["cheap", "free"]);
  });

  it("adds only words not already on the list", () => {
    expect(saveWords(["cheap"], ["CHEAP", "free"])).toEqual(["cheap", "free"]);
  });

  it("edits one word in place and folds a duplicate into it", () => {
    expect(saveWords(["cheap", "free", "deal"], ["bargain"], "free")).toEqual(["cheap", "bargain", "deal"]);
    expect(saveWords(["cheap", "free"], ["Cheap"], "free")).toEqual(["Cheap"]);
  });

  it("removes ignoring case", () => {
    expect(removeWord(["cheap", "free"], "FREE")).toEqual(["cheap"]);
  });
});
