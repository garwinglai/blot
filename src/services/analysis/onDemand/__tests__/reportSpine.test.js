import { describe, it, expect } from "vitest";
import { __test__ } from "../reason";

const { SYSTEM_PROMPT } = __test__;
const FLAT = SYSTEM_PROMPT.replace(/\s+/g, " ");

/**
 * Pins only the contracts the code and the owner rely on, never the prose around them.
 *
 * Why the format exists: the report draws each finding as its own row, and readFindings.js reads
 * this exact shape out of the body. Findings replaced the six-section essay on 2026-11-18 (owner's
 * call): the essay repeated the drawn numbers and ran 3,500 to 4,500 characters.
 *
 * Why the verdict rule matters: splitRead lifts the body's FIRST PARAGRAPH as the headline,
 * notification title and campaigns-list line. A body opening on a heading has no verdict.
 *
 * ⚠️ Do not pin phrasing here. The previous version of this file asserted shouted sentences and
 * incident examples word for word, which locked the prompt into the rule-pile it was rewritten
 * out of on 2026-10-06.
 */

describe("the findings format", () => {
  it("states the heading shape the parser reads, and its two vocabularies", () => {
    expect(FLAT).toContain("## <Topic> · <severity>");
    expect(FLAT).toContain("Topic is one of Tracking, Cost, Funnel, Ads, Page, Plan");
    expect(FLAT).toContain("Severity is one of problem, watch, good, note");
    expect(FLAT).toContain("use no other headings");
  });

  it("no longer asks for the six essay sections or for charts", () => {
    for (const old of ["## Can you trust this", "## What it's costing", "## Where it's leaking", "## Which ads are working", "```chart"]) {
      expect(SYSTEM_PROMPT).not.toContain(old);
    }
  });

  it("makes the first paragraph the verdict, with nothing above it", () => {
    expect(FLAT).toContain("The verdict is the first paragraph");
    expect(FLAT).toContain("nothing above it");
    expect(SYSTEM_PROMPT.indexOf("The verdict is the first paragraph")).toBeLessThan(SYSTEM_PROMPT.indexOf("## <Topic> · <severity>"));
  });

  it("asks for the three glance lines the report places beside its blocks, between verdict and findings", () => {
    for (const label of ["Next:", "Spend:", "Funnel:"]) expect(SYSTEM_PROMPT).toContain(`   ${label} <`);
    const at = SYSTEM_PROMPT.indexOf("   Next: <");
    expect(SYSTEM_PROMPT.indexOf("The verdict is the first paragraph")).toBeLessThan(at);
    expect(at).toBeLessThan(SYSTEM_PROMPT.indexOf("## <Topic> · <severity>"));
  });

  it("asks nothing to appear in every read, which would fight the three-to-five limit", () => {
    expect(FLAT).not.toMatch(/in every read/i);
  });

  it("keeps the exact fact keys the economics read", () => {
    for (const key of ["`lead_close_rate`", "`retained_periods`", "`avg_sale_value_cents`"]) expect(FLAT).toContain(key);
  });

  it("keeps the creative fence the report renders", () => {
    expect(SYSTEM_PROMPT).toContain("```creative");
  });

  it("does not shout", () => {
    expect(SYSTEM_PROMPT).not.toContain("⚠️");
  });
});
