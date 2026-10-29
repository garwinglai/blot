/**
 * The record of what has been tested is the asset that compounds in advertising.
 * Every creative lives on its draft; meta_ads says which ones reached Meta.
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
import { formatCreativeLedger, ledgerEntries, withSplits } from "../creativeLedger";

const ran = {
  ad_ids: ["111"], angle: "Leak-proof", hook: "Every pad says leak-proof",
  headline: "Leak-proof or it doesn't count", primary_text: "Absorbs a whole accident.",
  image_url: "https://a.png", pushed: true,
};
const neverRan = {
  ad_ids: [], angle: "Wash it, reuse it", hook: "Stop rebuying every week",
  headline: null, primary_text: null, image_url: "https://b.png", pushed: false,
};
const ranEarlier = { ...ran, ad_ids: ["999"], angle: "Made to last" };

const leak = (headline, ad_id = null, pushed = false) => ({
  ad_ids: ad_id ? [ad_id] : [], angle: "Won't leak on your floors", hook: "Every pad says leak-proof",
  headline, primary_text: null, image_url: null, pushed,
});

describe("grouping by angle", () => {
  it("counts the executions, because one bad shot is not a dead angle", () => {
    const out = formatCreativeLedger([leak("a"), leak("b"), leak("c")]);
    expect(out).toContain("ANGLE: Won't leak on your floors — 3 executions");
  });

  it("says UNTESTED when no execution of the angle ever ran", () => {
    const out = formatCreativeLedger([leak("a"), leak("b")]);
    expect(out).toContain("none ever ran");
    expect(out).toContain("UNTESTED, not disproven");
  });

  it("blames the ANGLE when several executions ran and failed", () => {
    const out = formatCreativeLedger(
      [leak("a", "1", true), leak("b", "2", true), leak("c", "3", true)],
      { 1: { spend_cents: 20000 }, 2: { spend_cents: 20000 }, 3: { spend_cents: 20000 } },
    );
    expect(out).toContain("$600.00 spent");
    expect(out).toContain("the ANGLE is the problem, not the shot");
  });

  it("blames the SHOT when only one execution ran", () => {
    // The distinction this grouping exists for. Retiring an angle over a single
    // weak execution throws away an idea that was never really tested.
    const out = formatCreativeLedger([leak("a", "1", true)], { 1: { spend_cents: 20000 } });
    expect(out).toContain("SINGLE execution");
    expect(out).toContain("may be the shot, not the angle");
  });

  it("keeps distinct angles in separate groups", () => {
    const out = formatCreativeLedger([leak("a"), { ...leak("b"), angle: "Fits your home" }]);
    expect(out).toContain("ANGLE: Won't leak on your floors — 1 execution");
    expect(out).toContain("ANGLE: Fits your home — 1 execution");
  });

  it("groups untracked creatives together rather than dropping them", () => {
    expect(formatCreativeLedger([{ ...leak("a"), angle: null }])).toContain("(angle not recorded)");
  });

  it("treats the same angle stored two ways as ONE angle", () => {
    // Legacy experiments store a snake_case angle_id; cohort boxes store a human
    // label. Splitting them showed 8 angles where there were 4, each looking half
    // as tested — the precise wrong conclusion this block exists to prevent.
    const out = formatCreativeLedger([
      { ...leak("a"), angle: "won_t_leak_on_your_floors" },
      { ...leak("b"), angle: "Won't leak on your floors" },
    ]);
    expect((out.match(/^ANGLE: /gm) || []).length).toBe(1);
    expect(out).toContain("2 executions");
  });

  it("shows the readable label, not the stored id", () => {
    const out = formatCreativeLedger([
      { ...leak("a"), angle: "won_t_leak_on_your_floors" },
      { ...leak("b"), angle: "Won't leak on your floors" },
    ]);
    expect(out).toContain("ANGLE: Won't leak on your floors");
    expect(out).not.toContain("ANGLE: won_t_leak");
  });

  it("still shows the id when that is all there is", () => {
    expect(formatCreativeLedger([{ ...leak("a"), angle: "some_angle_id" }]))
      .toContain("ANGLE: some_angle_id");
  });

  it("tells Blot to count executions, not just angles", () => {
    expect(formatCreativeLedger([leak("a")])).toContain("COUNT THE EXECUTIONS");
  });
});

describe("formatCreativeLedger", () => {
  it("says nothing when there is no history", () => {
    expect(formatCreativeLedger([])).toBe("");
    expect(formatCreativeLedger(null)).toBe("");
  });

  it("reports the money for a creative that ran", () => {
    const out = formatCreativeLedger([ran], {
      111: { spend_cents: 42000, conversions: 6, cost_per_result_cents: 7000 },
    });
    expect(out).toContain("$420.00, 6 results at $70.00 each");
  });

  it("marks a never-pushed creative as UNTESTED, not as a failure", () => {
    const out = formatCreativeLedger([neverRan]);
    expect(out).toContain("never ran");
    expect(out).toContain("UNTESTED, not disproven");
  });

  it("keeps a creative that is no longer on the campaign", () => {
    // The one the old block silently dropped, and the one whose angle most needs
    // not to be re-pitched.
    const out = formatCreativeLedger([ranEarlier], {});
    expect(out).toContain("Made to last");
    expect(out).toContain("numbers no longer retrievable");
  });

  it("carries the angle, headline and copy so an idea can be compared", () => {
    const out = formatCreativeLedger([ran], {});
    expect(out).toContain("ANGLE: Leak-proof");
    expect(out).toContain("Leak-proof or it doesn't count");
    expect(out).toContain("Absorbs a whole accident.");
  });

  it("says angle not recorded rather than dropping an untracked creative", () => {
    // Silently omitting it would read as "never tried", the one wrong answer.
    expect(formatCreativeLedger([{ ...ran, angle: null, hook: null }], {})).toContain("(angle not recorded)");
  });

  it("tells Blot what the list is FOR", () => {
    const out = formatCreativeLedger([ran, neverRan], {});
    expect(out).toContain("is dead");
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
    const out = formatCreativeLedger([{ angle: "Untried angle", pushed: false, ad_ids: [] }]);
    expect(out).toContain("Untried angle");
    expect(out).toContain("UNTESTED");
  });
});

describe("one entry per creative, from the draft and meta_ads", () => {
  const draft = (creatives) => ({ plan_id: "plan-1", updated_at: "2026-08-20T00:00:00Z", creatives });
  const automation = {
    ad_index: 0, asset_id: "asset-0",
    angle: { label: "Meta ads that run themselves", hook: "Meta ads that run themselves." },
    copy: {
      headlines: [{ text: "Meta Ads that build and run themselves." }],
      primary_texts: [{ text: "Meta ads that run themselves. Hands off." }],
    },
  };
  const launch = (meta_ad_id, ad_index = 0) => ({ meta_ad_id, plan_id: "plan-1", ad_index, creative: null, strategy: null });

  // Live 2026-10-28: the draft and the launch photocopy were both listed, so the ad that got
  // the only lead showed up a second time as "built and never ran", and Blot told the owner
  // a second version of their winner was waiting. It was the same ad.
  it("lists a launched creative ONCE, as launched, never as an unrun second version", () => {
    const entries = ledgerEntries({ drafts: [draft([automation])], launched: [launch("120249882055310214")] });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ pushed: true, ad_ids: ["120249882055310214"], headline: "Meta Ads that build and run themselves." });
    const out = formatCreativeLedger(entries, { "120249882055310214": { spend_cents: 14247, conversions: 1 } });
    expect(out).not.toContain("never ran");
    expect(out).toContain("1 execution, 1 ran | $142.47 spent, 1 result");
  });

  it("keeps one creative launched into two ad sets as one creative with both Meta ads", () => {
    const entries = ledgerEntries({ drafts: [draft([automation])], launched: [launch("a1"), launch("a2")] });
    expect(entries).toHaveLength(1);
    expect(entries[0].ad_ids).toEqual(["a1", "a2"]);
    const out = formatCreativeLedger(entries, { a1: { spend_cents: 1000, conversions: 1 }, a2: { spend_cents: 3000, conversions: 1 } });
    expect(out).toContain("$40.00 spent, 2 results at $20.00 each");
  });

  it("a built draft with no launch is the one that never ran", () => {
    const entries = ledgerEntries({ drafts: [draft([automation])], launched: [] });
    expect(entries[0].pushed).toBe(false);
  });

  it("skips a box with nothing bound to it", () => {
    expect(ledgerEntries({ drafts: [draft([{ ad_index: 1, angle: { label: "Slot" } }])], launched: [] })).toEqual([]);
  });

  it("still lists a Meta ad Blot made with no draft behind it", () => {
    const entries = ledgerEntries({
      drafts: [],
      launched: [{ meta_ad_id: "c1", plan_id: null, ad_index: null, name: "Refresh | Image", creative: null, strategy: { angle_label: "Proof" } }],
    });
    expect(entries).toEqual([expect.objectContaining({ pushed: true, ad_ids: ["c1"], angle: "Proof", headline: "Refresh | Image" })]);
  });

  // The other half of the same lie: an ad that ran, whose live numbers did not come back,
  // was called "none ever ran ... UNTESTED".
  it("an angle that launched is never called untested because its live numbers are missing", () => {
    const out = formatCreativeLedger([ran], {});
    expect(out).not.toContain("none ever ran");
    expect(out).toContain("1 ran | its spend could not be read right now");
  });
});

describe("an ad edited in Ads Manager", () => {
  // The draft slot now holds the edited version, and the Meta ad's history points at both.
  it("is still one launched creative, matched through its versions", () => {
    const drafts = [{
      plan_id: "plan-1",
      creative_ids: { 0: "v2" },
      creatives: [{ ad_index: 0, asset_id: "a", angle: { label: "Automation" }, copy: { headlines: [{ text: "Your ads, on autopilot." }] } }],
    }];
    const launched = [{ meta_ad_id: "m1", plan_id: "plan-1", ad_index: 0, versions: [{ creative_id: "v1" }, { creative_id: "v2" }] }];
    const entries = ledgerEntries({ drafts, launched });
    expect(entries).toEqual([expect.objectContaining({ pushed: true, ad_ids: ["m1"], headline: "Your ads, on autopilot." })]);
  });
});

describe("an edited ad's money", () => {
  // The new words never spent the old words' money: each keeps what it earned.
  it("credits the current words only with what came after the edit, and the old words with the rest", () => {
    const entry = { ...ran, headline: "Your ads make money, or get money back." };
    const [withSplit] = withSplits([entry], new Map([["111", {
      edited_at: "2026-10-29T17:34:37Z", since: { spend_cents: 1250, conversions: 0 }, previous: { headline: "Your ads make money, or get a refund." },
    }]]));
    const out = formatCreativeLedger([withSplit], { 111: { spend_cents: 14247, conversions: 1 } });
    expect(out).toContain("edited Oct 29. With these words since then: $12.50, 0 results");
    expect(out).toContain('before the edit it said "Your ads make money, or get a refund.": $129.97, 1 result');
  });

  it("leaves an unedited ad exactly as it was", () => {
    expect(withSplits([ran], new Map())).toEqual([ran]);
  });
});
