/**
 * The record of what has been tested is the asset that compounds in advertising,
 * and it already existed — every generated_ads row carries an image, its copy and
 * the angle it tested. What didn't exist was the read-back.
 *
 * The old block joined on meta_ad_id against the ads Meta currently returns, so a
 * creative dropped out of Blot's memory the moment it was paused or deleted, and
 * one that was built but never pushed was never in it. On the dogfood database
 * that hid 34 of 65 creatives.
 *
 * The distinction these tests exist to protect: an angle that RAN and failed is
 * evidence against it. An angle that was BUILT AND NEVER PUSHED is not evidence
 * of anything, and collapsing the two would quietly retire ideas nobody tested.
 */

import { describe, it, expect } from "vitest";
import { formatCreativeLedger } from "../creativeLedger";

const ran = {
  ad_id: "111", angle: "Leak-proof", hook: "Every pad says leak-proof",
  headline: "Leak-proof or it doesn't count", primary_text: "Absorbs a whole accident.",
  image_url: "https://a.png", pushed: true,
};
const neverRan = {
  ad_id: null, angle: "Wash it, reuse it", hook: "Stop rebuying every week",
  headline: null, primary_text: null, image_url: "https://b.png", pushed: false,
};
const ranEarlier = { ...ran, ad_id: "999", angle: "Made to last" };

describe("formatCreativeLedger", () => {
  it("says nothing when there is no history", () => {
    expect(formatCreativeLedger([])).toBe("");
    expect(formatCreativeLedger(null)).toBe("");
  });

  it("reports the money for a creative that ran", () => {
    const out = formatCreativeLedger([ran], {
      111: { spend_cents: 42000, conversions: 6, cost_per_result_cents: 7000, status: "ACTIVE" },
    });
    expect(out).toContain("RAN — spent $420.00, 6 results at $70.00 each");
    expect(out).toContain("ACTIVE");
  });

  it("marks a never-pushed creative as UNTESTED, not as a failure", () => {
    const out = formatCreativeLedger([neverRan]);
    expect(out).toContain("NEVER RAN");
    expect(out).toContain("untested, not disproven");
  });

  it("keeps a creative that is no longer on the campaign", () => {
    // The one the old block silently dropped, and the one whose angle most needs
    // not to be re-pitched.
    const out = formatCreativeLedger([ranEarlier], {});
    expect(out).toContain("Made to last");
    expect(out).toContain("RAN EARLIER");
    expect(out).toContain("aren't retrievable here");
  });

  it("carries the angle, hook, headline and copy so an idea can be compared", () => {
    const out = formatCreativeLedger([ran], {});
    expect(out).toContain("angle: Leak-proof");
    expect(out).toContain('hook: "Every pad says leak-proof"');
    expect(out).toContain('headline: "Leak-proof or it doesn\'t count"');
    expect(out).toContain("Absorbs a whole accident.");
  });

  it("says angle not recorded rather than dropping an untracked creative", () => {
    // Silently omitting it would read as "never tried", the one wrong answer.
    expect(formatCreativeLedger([{ ...ran, angle: null, hook: null }], {})).toContain("angle not recorded");
  });

  it("tells Blot what the list is FOR", () => {
    const out = formatCreativeLedger([ran, neverRan], {});
    expect(out).toContain("evidence against it");
    expect(out).toContain("still open");
    expect(out).toContain("territory this list has not covered");
  });

  it("truncates a long primary text instead of flooding the prompt", () => {
    const out = formatCreativeLedger([{ ...ran, primary_text: "x".repeat(500) }], {});
    expect(out).toMatch(/x{100,170}…/);
  });

  it("handles a pushed creative with no spend yet", () => {
    const out = formatCreativeLedger([ran], { 111: { spend_cents: 0, conversions: 0 } });
    expect(out).toContain("no spend recorded yet");
  });
});

describe("nothing in the block may be mistaken for an ad id", () => {
  it("does not number the entries", () => {
    // Dogfooding, Blot read "1.", "4." and "11." as ad ids and called Meta with
    // them. Three failed API calls and an error path, from a list format.
    const out = formatCreativeLedger([ran, neverRan, ranEarlier], {});
    expect(out).not.toMatch(/\n\d+\. /);
  });

  it("prints a real Meta ad id in the one shape that IS an id", () => {
    expect(formatCreativeLedger([ran], {})).toContain("[ad 111]");
  });

  it("prints no id at all for a creative that never reached Meta", () => {
    // Scoped to the entry lines: the header quotes "[ad <id>]" as the example of
    // what an id looks like, so a whole-block match would hit that instead.
    const entries = formatCreativeLedger([neverRan], {}).split("\n- ").slice(1);
    expect(entries.join("")).not.toContain("[ad ");
  });

  it("says so in words too", () => {
    expect(formatCreativeLedger([ran], {})).toContain("never pass anything else");
  });
});

describe("a cohort box that was never bound", () => {
  it("is not a creative", () => {
    // A seeded box carries an angle and a landing url before anything is built
    // into it. Listing it as tested is the same lie as dropping a killed ad,
    // just in the other direction: it would retire an angle nobody ever shot.
    const out = formatCreativeLedger([{ angle: "Untried angle", pushed: false, ad_id: null }]);
    expect(out).toContain("Untried angle");
    expect(out).toContain("NEVER RAN");
  });
});
