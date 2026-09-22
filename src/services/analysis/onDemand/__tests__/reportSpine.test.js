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
  /**
   * ⚠️ UNIQUENESS IS CHECKED INSIDE THE LIST ONLY. Rules elsewhere legitimately name a slot to say
   * something about it ("a retrospective still writes `## Which ads are working`"), so counting
   * occurrences across the whole prompt would fail on a correct edit. What must stay unique — and
   * ordered — is the list itself.
   */
  const listBlock = (() => {
    const from = SYSTEM_PROMPT.indexOf("THE VERDICT, AND NOTHING MAY BE PLACED ABOVE IT");
    const to = SYSTEM_PROMPT.indexOf("- DIAGNOSE, never just describe", from);
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    return SYSTEM_PROMPT.slice(from, to);
  })();

  it("names every section exactly once as a numbered slot, in order", () => {
    /**
     * ⚠️ MATCH THE NUMBERED ENTRIES, not every mention. A slot's own prose legitimately names
     * another slot — slot 0 cites `## Can you trust this` to explain the bug it exists to prevent —
     * so counting bare occurrences fails on correct text. What must be unique and ordered is the
     * "N. `## Header`" entry itself.
     */
    const entries = [...listBlock.matchAll(/(\d)\. `(## [^`]+)`/g)].map((m) => m[2]);
    expect(entries).toEqual(SPINE);
  });

  it("puts the trust caveat first, because a caveat after a cost read is a correction", () => {
    // ⚠️ The owner has already acted on a number by the time a late caveat arrives.
    expect(SYSTEM_PROMPT.indexOf("`## Can you trust this`")).toBeLessThan(SYSTEM_PROMPT.indexOf("`## What it's costing`"));
    expect(FLAT).toContain("BEFORE ANY COST READ");
  });

  it("keeps the sections conditional and the prose Blot's", () => {
    // ⚠️ A FIXED SET of sections would be the prescriptive playbook this product refuses to be.
    // Every slot must carry its own skip condition.
    expect(FLAT).toContain("skip every one that does not apply");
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

  /**
   * ⚠️ MEASURED FAILURE, NOT A HYPOTHETICAL. The first real read written against this list opened
   * with `## Can you trust this` as its very first line. `splitRead` takes the first paragraph, found
   * a heading, and returned an empty headline — so the report's lifted verdict, the notification
   * title and the campaigns-list line were all blank on a read whose body was otherwise excellent.
   * The numbered list read as "where the body starts" and overrode the verdict rule above it.
   */
  it("makes the verdict slot 0 OF the order, not a rule beside it", () => {
    // ⚠️ A warning next to the list lost to the list, twice. The list reads as the shape of the body,
    // so the verdict has to be IN it.
    expect(FLAT).toContain("THE VERDICT, AND NOTHING MAY BE PLACED ABOVE IT");
    expect(FLAT).toContain("Nothing goes first. This does.");
    expect(SYSTEM_PROMPT.indexOf("THE VERDICT, AND NOTHING MAY BE PLACED ABOVE IT")).toBeLessThan(SYSTEM_PROMPT.indexOf("`## Can you trust this`"));
    /**
     * ⚠️ NO INSTRUCTION MAY TELL A SECTION TO GO "FIRST". Three real reads opened on
     * `## Can you trust this` because slot 1 carried "⚠️ IT GOES FIRST OR NOWHERE" — an absolutist,
     * capitalised, warning-marked rule that beat the verdict rule written above it. The model obeyed
     * correctly; the instruction was wrong. Only slot 0 may claim first position.
     */
    expect(FLAT).not.toContain("IT GOES FIRST OR NOWHERE");
    expect(FLAT).toContain("never the first thing in the body");
    // The rule it collided with must still be there to collide with.
    expect(FLAT).toContain("YOUR FIRST PARAGRAPH IS THE VERDICT");
  });

  /**
   * ⚠️ THE PROMPT HAS TWO ORDERED LISTS AND NEVER SAID THEY WERE DIFFERENT AXES. `── THE METHOD ──`
   * says "Run these in order", its step 2 is "Validity first" and step 3 is "CAN I TRUST IT YET?" —
   * so the writer followed the thinking sequence straight onto the page and opened four consecutive
   * real reads on the trust caveat, each shipping an EMPTY verdict. Renaming and re-emphasising the
   * spine did not touch it, because the spine was competing with the METHOD, not with a stray line.
   */
  it("separates the order you think in from the order you write in", () => {
    expect(FLAT).toContain("THIS IS THE ORDER YOU THINK IN, NOT THE ORDER YOU WRITE IN");
    expect(FLAT).toContain("Think in this order. Write in that one.");
    // And the written list points back, so neither can be read alone.
    expect(FLAT).toContain("THE WRITTEN ORDER, WHICH IS NOT THE ORDER OF `── THE METHOD ──` ABOVE");
    // The method must still say validity first — it is right about thinking.
    expect(FLAT).toContain("IS IT REAL? Validity first.");
  });

  /**
   * ⚠️ MEASURED ON A REAL DOGFOOD READ (2026-09-22, campaign 120249882053350214): it wrote
   * `## The next play` — which is the name of METHOD step 7 — and re-titled slot 5 to
   * `## Which ads worked` for a paused campaign. So the thinking sequence leaks onto the page as
   * HEADINGS too, not just as the opening. Same root cause as the empty-verdict bug.
   */
  it("forbids method step names as headings, and tense changes to the slots", () => {
    expect(FLAT).toContain("NONE OF THESE STEP NAMES IS EVER A SECTION HEADING");
    expect(FLAT).toContain("`## The next play`");
    // The specific re-title seen live, named so the rule is not abstract.
    expect(FLAT).toContain("USE THEIR EXACT WORDS");
    expect(FLAT).toContain("not `## Which ads worked`");
    // ⚠️ The method must still carry step 7 — it is right about thinking, just not about headings.
    expect(FLAT).toContain("7. THE NEXT PLAY");
  });

  /**
   * ⚠️ SEEN ON TWO CAMPAIGNS, AND IT IS THE ONE LINE THE OWNER ACTUALLY READS. The verdict becomes
   * the report headline, the notification title and the campaigns-list line — and it opened with
   * "This is my fifth look and the run is unchanged" and "This builds on my last read from earlier
   * today". Both are facts about the READING, not judgments about the campaign.
   *
   * The cause was a continuity instruction telling the writer to "place today's verdict on that arc",
   * which outranked the scene-setter ban written elsewhere. Third time tonight one instruction quietly
   * beat another; the fix is always to correct the losing side's NEIGHBOUR, not to shout louder.
   */
  it("keeps the trajectory out of the verdict's opening", () => {
    expect(FLAT).toContain("THE ARC IS NOT THE VERDICT'S OPENING");
    // An unchanged campaign still has a standing judgment — silence is not the alternative.
    expect(FLAT).toContain("an unchanged campaign has not stopped having one");
    // The two phrasings that actually shipped, named so the ban is not abstract.
    expect(FLAT).toContain("'this is my fifth look'");
    expect(FLAT).toContain("'this builds on my last read, nothing has moved'");
    // And the instruction that caused it no longer says to put the verdict on the arc.
    expect(FLAT).not.toContain("place today's verdict on that arc");
  });

  it("routes a landing-page finding into the leak section rather than its own", () => {
    // Page fixes ride out as advisory cards; the body owes the connection to the money.
    expect(FLAT).toContain("A LANDING PAGE FINDING BELONGS HERE, not in a section of its own");
  });
});
