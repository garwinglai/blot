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
    // No panel-only option leaked into the funnel's call.
    expect(route).not.toContain("maxBrands");
    expect(route).not.toContain("unmetered");
  });

  /**
   * ⚠️ ANGLE TAGGING IS OFF BEFORE SIGNUP ON PURPOSE. It is another model call
   * with no account to bill, on the one screen where a visitor is already
   * waiting on a brand read, a page audit and up to three rounds of search.
   * Keying it to the meter is what keeps "is there an account" and "should we
   * spend" as one decision instead of two that can drift apart.
   */
  it("tags angles only when there is an account to bill", () => {
    expect(engine).toContain("tagAngles = !unmetered");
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
    // ...and each call site must pass it. Four helpers + the engine's own
    // parameter is five defaults; four call sites forward it.
    expect(engine.match(/unmetered = true/g)?.length).toBe(5);
    expect(engine.match(/^\s+unmetered,$/gm)?.length).toBe(4);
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
