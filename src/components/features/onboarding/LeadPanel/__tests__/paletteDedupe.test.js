import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * LeadBrandMarks keys its swatches by hex, so a palette holding the same colour
 * twice gives React duplicate keys and crashes the panel.
 *
 * Both layers dedupe. `brand.analysis.colors` is stored on the lead row, so older
 * rows can still carry a duplicate pair.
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
