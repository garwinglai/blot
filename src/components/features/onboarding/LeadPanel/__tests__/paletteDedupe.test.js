import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { mergeBrandColors } from "@/services/brand/mergeBrandColors";

/**
 * LeadBrandMarks keys its swatches by hex, so a palette holding the same colour
 * twice gives React duplicate keys and crashes the panel.
 *
 * Both layers dedupe. `brand.analysis.colors` is stored on the lead row, so older
 * rows can still carry a duplicate pair.
 */
const read = (p) => readFileSync(resolve(__dirname, p), "utf8");

describe("a duplicated brand colour cannot reach the swatches", () => {
  /**
   * ⚠️ Asserts the OUTPUT now. This used to read the merge function's source
   * text, because it was a private copy inside analyzeBrandFromUrl and there
   * was nothing to import. It is shared with the signed-in brand kit now, so
   * the real behaviour is testable — and the test covers both paths at once.
   */
  it("dedupes the measured colours, not just the model's", () => {
    // lululemon: Firecrawl reports the same hex as primary and secondary.
    const out = mergeBrandColors(["#C8102E"], { primary: "#C8102E", secondary: "#c8102e" }, ["#0A0A0A"]);
    expect(out).toHaveLength(new Set(out.map((c) => c.toLowerCase())).size);
    expect(out).toEqual(["#C8102E", "#0A0A0A"]);
  });

  it("the panel dedupes what it was handed, for rows written before the fix", () => {
    const source = read("../LeadBrandMarks.jsx");
    const fn = source.slice(source.indexOf("export default function LeadBrandMarks"));
    expect(fn).toMatch(/seen\.(has|add)\(/);
  });
});
