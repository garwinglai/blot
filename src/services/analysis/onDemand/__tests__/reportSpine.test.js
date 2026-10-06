import { describe, it, expect } from "vitest";
import { __test__ } from "../reason";

const { SYSTEM_PROMPT } = __test__;
const FLAT = SYSTEM_PROMPT.replace(/\s+/g, " ");

/**
 * Pins only the contracts the code and the owner rely on, never the prose around them.
 *
 * Why the spine exists: two reads of one campaign used to come back in different shapes, so an
 * owner could not learn where to look. Sections are conditional, their order is fixed.
 *
 * Why the verdict rule matters: splitRead lifts the body's FIRST PARAGRAPH as the headline,
 * notification title and campaigns-list line. A body opening on a heading has no verdict.
 *
 * ⚠️ Do not pin phrasing here. The previous version of this file asserted shouted sentences and
 * incident examples word for word, which locked the prompt into the rule-pile it was rewritten
 * out of on 2026-10-06.
 */
const SPINE = [
  "## Can you trust this",
  "## What it's costing",
  "## Where it's leaking",
  "## Against your plan",
  "## Which ads are working",
  "## Since your last changes",
];

describe("the report spine", () => {
  it("lists every section once, numbered, in order", () => {
    const entries = [...SYSTEM_PROMPT.matchAll(/^\s*\d\. `(## [^`]+)`/gm)].map((m) => m[1]);
    expect(entries).toEqual(SPINE);
  });

  it("keeps sections conditional and closed", () => {
    expect(FLAT).toContain("skipping any that do not apply");
    expect(FLAT).toContain("Use no other headings");
  });

  it("makes the first paragraph the verdict, with nothing above it", () => {
    expect(FLAT).toContain("The first paragraph is the verdict");
    expect(FLAT).toContain("nothing above it");
    expect(SYSTEM_PROMPT.indexOf("The first paragraph is the verdict")).toBeLessThan(SYSTEM_PROMPT.indexOf("1. `## Can you trust this`"));
  });

  it("keeps the exact fact keys the economics read", () => {
    for (const key of ["`lead_close_rate`", "`retained_periods`", "`avg_sale_value_cents`"]) expect(FLAT).toContain(key);
  });

  it("keeps the fence shapes the report renders", () => {
    expect(SYSTEM_PROMPT).toContain("```chart");
    expect(SYSTEM_PROMPT).toContain("```creative");
  });

  it("does not shout", () => {
    expect(SYSTEM_PROMPT).not.toContain("⚠️");
  });
});
