import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (p) => readFileSync(join(process.cwd(), "src", p), "utf8");

/**
 * One engine, two callers, and the differences between them are money.
 *
 * ⚠️ SOURCE-TEXT ASSERTIONS, FOR THE SAME REASON claimLanding.test.js USES THEM.
 * Every failure guarded here is silent: the research still runs, still returns a
 * competitive set, and still looks right — it just bills the wrong account, or
 * spends on the one surface that cannot afford the seconds. There is no wrong
 * output to assert on, and no live Supabase or Ad Library in this suite to run
 * the real thing against.
 */
describe("the research engine defaults to what onboarding needed", () => {
  const engine = read("services/onboarding/competitorResearch.js");

  /**
   * ⚠️ THE PRE-SIGNUP AUDITION IS THE HIGHEST-STAKES SURFACE IN THE PRODUCT, so
   * calling the engine the old way has to stay byte-for-byte the old behaviour.
   * Every parameter the panel added defaults to what /start already did.
   */
  it("keeps every added option defaulted to the pre-signup behaviour", () => {
    expect(engine).toContain("maxBrands = BRANDS");
    expect(engine).toContain("unmetered = true");
    expect(engine).toContain("named = []");
    expect(engine).toContain('country = "US"');
  });

  it("still lets the onboarding route call it with three arguments", () => {
    const route = read("app/api/onboarding/analyze/route.js");
    expect(route).toContain("researchCompetitors({");
    /**
     * No panel-only OPTION leaked into the funnel's call. Asserted as the option
     * syntax rather than the bare word: this read `not.toContain("unmetered")`
     * and broke on a comment that used the word in prose, while the invariant
     * held. Same lesson as the meter test.
     */
    expect(route).not.toMatch(/\bmaxBrands\s*:/);
    expect(route).not.toMatch(/\bunmetered\s*:/);
  });

  /**
   * ⚠️ ANGLE TAGGING IS OFF BEFORE SIGNUP ON PURPOSE. It is another model call
   * with no account to bill, on the one screen where a visitor is already
   * waiting on a brand read, a page audit and up to three rounds of search.
   * Keying it to the meter is what keeps "is there an account" and "should we
   * spend" as one decision instead of two that can drift apart.
   */
  /**
   * ⚠️ REVERSED ON MEASUREMENT. This asserted `tagAngles = !unmetered` — tagging
   * off before signup, to protect the funnel from an unmetered call. The ledger
   * says a whole run is $0.033-$0.073 across seven calls and tagging is one of
   * them, so the saving was under a cent, while the cost was every section that
   * proves Blot did the work: the offer grid, the angles, the crowded split.
   */
  it("tags angles on every run, including before there is an account", () => {
    expect(engine).toContain("tagAngles = true,");
    expect(engine).not.toContain("tagAngles = !unmetered");
    expect(engine).toContain("if (tagAngles) {");
  });

  /**
   * ⚠️ ALL FOUR MODEL CALLS, OR THE PANEL GIVES ONE AWAY. readCompetitors was
   * the one that got missed: three of the four calls took the flag and the read
   * ran free on every panel run until it was caught.
   */
  it("threads the meter flag through every model call, not most of them", () => {
    // Each helper must DECLARE the flag in its own signature...
    const helpers = ["pickSearchTerms", "pickCompetitors", "readCompetitors", "visionCheck"];
    for (const fn of helpers) {
      const sig = engine.match(new RegExp(`async function ${fn}\\(([^)]*)\\)`))?.[1] || "";
      expect(sig, `${fn} must take the meter flag`).toContain("unmetered");
    }
    // ...and each call site must pass it. Four helpers plus the engine's own
    // parameter is five defaults.
    expect(engine.match(/unmetered = true/g)?.length).toBe(5);

    /**
     * ⚠️ ASSERTED BY CALL SITE, NOT BY COUNTING THE LITERAL. This used to count
     * four `unmetered,` lines, and the count broke the moment the vision and
     * read gates were merged into one Promise.all sharing a `subject` object —
     * while every call was still metered. A count cannot tell a real regression
     * from a refactor, so it is the wrong instrument for an invariant that
     * exists because one call really did run free.
     */
    expect(engine).toMatch(/const subject = \{[\s\S]*?unmetered,[\s\S]*?\};/);
    /**
     * ⚠️ THE SPREAD IS THE INVARIANT, NOT THE EXACT ARGUMENT LIST. This read the
     * whole call as a literal and broke when `terms: searched` was threaded in
     * for the on-topic count, while every gate still inherited the flag. Assert
     * that each gate takes `shown` and spreads `subject`; what else rides along
     * is free to change.
     */
    for (const fn of ["visionCheck", "readCompetitors"]) {
      expect(engine, "concurrent gate must inherit the meter flag")
        .toMatch(new RegExp(`${fn}\\(\\{ brands: shown,[^}]*\\.\\.\\.subject \\}\\)`));
    }
    for (const fn of ["pickSearchTerms", "pickCompetitors"]) {
      const call = engine.slice(engine.indexOf(`await ${fn}(`));
      expect(call.slice(0, 400), `${fn} call must pass the meter flag`).toContain("unmetered");
    }
  });

  /**
   * ⚠️ THE MARKET HAS TO REACH BOTH THE SEARCH AND THE LIBRARY READ. It reached
   * only the search once, so a rival found by a US keyword was then counted
   * worldwide — Allbirds read as 30 live ads with 0 running in the US.
   */
  it("scopes both the keyword search and the library read to one market", () => {
    expect(engine).toContain("searchAdLibrary({ query: term, limit: SEARCH_LIMIT, country })");
    expect(engine.match(/fetchAdvertiserAds\(\{[^}]*country[^}]*\}\)/g)?.length).toBe(2);
  });
});
