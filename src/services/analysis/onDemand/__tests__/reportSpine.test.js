import { describe, it, expect } from "vitest";
import { __test__ } from "../reason";

const { SYSTEM_PROMPT } = __test__;

/**
 * ⚠️ THE PROMPT IS AN ARRAY JOINED BY NEWLINES, so every phrase longer than one array element is
 * split by a "\n" plus indentation. Matching the raw string silently fails on exactly the sentences
 * worth pinning, so collapse whitespace first and assert against that.
 */
const FLAT = SYSTEM_PROMPT.replace(/\s+/g, " ");

/**
 * ⚠️ SECTIONS CONDITIONAL, ORDER FIXED — and only the ORDER is testable, which is exactly the
 * invariant worth pinning. Prose cannot be asserted and should not be; what breaks silently is a
 * later edit inserting a seventh section, renaming one, or reordering two, after which two reads of
 * one campaign stop looking like one product again.
 *
 * Why the spine exists: measured over every analysis ever written, the FIRST read on a campaign is
 * the worst one, and an evaluating owner only ever sees read one. Same campaign three days apart,
 * read 7 blamed the landing page and dismissed a $157 CPM while reads 3-5 led with that CPM. The
 * CONTENT half is now settled in arithmetic (funnel_vs_plan); this pins the SHAPE half.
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
  it("names every section exactly once, in order", () => {
    const positions = SPINE.map((h) => SYSTEM_PROMPT.indexOf(`\`${h}\``));
    expect(positions.every((p) => p > 0)).toBe(true);
    // Strictly increasing: the fixed order IS the contract.
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(new Set(positions).size).toBe(SPINE.length);
  });

  it("puts the trust caveat first, because a caveat after a cost read is a correction", () => {
    // ⚠️ The owner has already acted on a number by the time a late caveat arrives.
    expect(SYSTEM_PROMPT.indexOf("`## Can you trust this`")).toBeLessThan(SYSTEM_PROMPT.indexOf("`## What it's costing`"));
    expect(FLAT).toContain("IT GOES FIRST OR NOWHERE");
  });

  it("keeps the sections conditional and the prose Blot's", () => {
    // ⚠️ A FIXED SET of sections would be the prescriptive playbook this product refuses to be.
    // Every slot must carry its own skip condition.
    expect(FLAT).toContain("SKIP EVERY ONE THAT DOES NOT APPLY");
    for (const cue of ["Skip when nothing can be priced", "Skip when delivery is too thin",
      "Skip when there is no recorded plan", "Skip on one ad", "Skip when nothing changed"]) {
      expect(FLAT).toContain(cue);
    }
  });

  it("does not invite a header outside the list", () => {
    // The palette line used to say "'## Headers' of 2-4 words", which licensed anything.
    expect(FLAT).not.toContain("'## Headers' of 2-4");
    expect(FLAT).toContain("no others");
    // And the verdict still must not be filed under a heading of its own.
    expect(FLAT).toContain("do NOT file the verdict under a '## The verdict' heading");
  });

  it("routes a landing-page finding into the leak section rather than its own", () => {
    // Page fixes ride out as advisory cards; the body owes the connection to the money.
    expect(FLAT).toContain("A LANDING PAGE FINDING BELONGS HERE, not in a section of its own");
  });
});
