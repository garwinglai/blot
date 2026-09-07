import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * ⚠️ A REGRESSION TEST FOR A CRASH, NOT FOR A COSMETIC REPEAT. LeadBrandMarks
 * keys its swatches by hex, so a palette holding the same colour twice is two
 * React children with the same key — React throws and the panel dies. Live on
 * lululemon.com, whose Firecrawl `primary` and `secondary` are both #C8102E.
 *
 * ⚠️ BOTH HALVES ARE ASSERTED BECAUSE THE UPSTREAM FIX IS NOT ENOUGH ON ITS OWN.
 * `brand.analysis.colors` is STORED on the lead row, so every lead captured
 * before mergeColors learned to dedupe still carries the pair and would still
 * crash the panel that renders it.
 */
const read = (p) => readFileSync(resolve(__dirname, p), "utf8");

describe("a duplicated brand colour cannot reach the swatches", () => {
  it("mergeColors dedupes the measured colours, not just the model's", () => {
    const source = read("../../../../../services/brand/analyzeBrandFromUrl.js");
    const fn = source.slice(source.indexOf("function mergeColors"));
    const body = fn.slice(0, fn.indexOf("\n}"));
    // The measured list is built with a duplicate check rather than taken whole.
    expect(body).toMatch(/measured\.some\(/);
    expect(body).not.toMatch(/const measured = \[firecrawlColors/);
  });

  it("the panel dedupes what it was handed, for rows written before the fix", () => {
    const source = read("../LeadBrandMarks.jsx");
    const fn = source.slice(source.indexOf("export default function LeadBrandMarks"));
    expect(fn).toMatch(/seen\.(has|add)\(/);
  });
});
