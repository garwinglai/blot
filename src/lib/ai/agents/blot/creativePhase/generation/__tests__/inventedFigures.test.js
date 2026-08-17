/**
 * Invented figures — caught where they are invented.
 *
 * ⚠️ THE LAYER MATTERS AND IT IS EASY TO GET WRONG. A live Blot ad rendered
 * "CPR: $18.40 ↑" and the obvious reading is that the image model made it up. It
 * did not: the stored generation_prompt contained that exact string, written by
 * the art director. Checking a finished picture against its own prompt can never
 * catch that, because the number is in both — a gate built that way passes it
 * clean and looks like it works.
 *
 * So the comparison that matters is scene-against-FACTS: a figure the advertiser
 * never supplied has been invented, wherever it appears.
 */

import { describe, it, expect } from "vitest";
import { figuresInPrompt } from "../renderCreativeChecked";

// The real prompt behind creative-8a5e5572-ad0.png, trimmed to the offending row.
const REAL_SCENE = 'The card shows four short real rows: a status pill reading "Learning" '
  + 'in dull amber, a row labelled "Audience: Broad" with a half-filled progress bar in muted '
  + 'violet, a cost line reading "CPR: $18.40" in pale grey, and a step reading "Day 4 of 14".';

describe("figuresInPrompt", () => {
  it("finds currency, percentages and multipliers", () => {
    expect(figuresInPrompt("$59 a month")).toEqual(["$59"]);
    expect(figuresInPrompt("94% kept it")).toEqual(["94%"]);
    expect(figuresInPrompt("ROAS 4.1x")).toEqual(["4.1x"]);
    expect(figuresInPrompt("$3,000 retainer, $3k/mo")).toEqual(["$3,000", "$3k"]);
  });

  // ⚠️ PROGRESS IS NOT PERFORMANCE. "Day 4 of 14" and "Step 2" describe where a
  // campaign is, not how it did, and flagging them would reroll good ads.
  it("ignores counts that describe position rather than performance", () => {
    expect(figuresInPrompt("a step reading \"Day 4 of 14\"")).toEqual([]);
    expect(figuresInPrompt("Step 2 of 3, at 9:41")).toEqual([]);
  });

  it("pulls the invented figure out of the real failing scene", () => {
    expect(figuresInPrompt(REAL_SCENE)).toEqual(["$18.40"]);
  });
});

describe("scene against facts", () => {
  const inventedIn = (scene, facts) => {
    const allowed = figuresInPrompt(...facts);
    return figuresInPrompt(scene).filter((f) => !allowed.includes(f));
  };

  it("flags a figure the facts never carried", () => {
    expect(inventedIn(REAL_SCENE, ["Stop paying to teach Meta's algorithm", "$59"]))
      .toEqual(["$18.40"]);
  });

  it("allows every figure the advertiser actually supplied", () => {
    const scene = 'a price tag reading "$59" beside invoices stamped "$3,000"';
    expect(inventedIn(scene, ["$3k/mo agency work for $59", '{"price":"$3,000"}'])).toEqual([]);
  });

  it("leaves a scene with no figures alone", () => {
    expect(inventedIn('a status pill reading "Active" and a half-filled bar', ["$59"])).toEqual([]);
  });

  // The last-resort repair: the label survives, the claim does not.
  //
  // ⚠️ AND IT MUST NOT DAMAGE THE REST OF THE SCENE. The first version of this
  // tidy-up collapsed whitespace before ANY quote, which welded `reading
  // "Learning"` into `reading"Learning"` — corrupting every quoted UI string in
  // the prompt to repair one row. This test failed on exactly that.
  const repair = (scene, facts) => {
    let out = scene;
    for (const fig of inventedIn(scene, facts)) out = out.split(fig).join("");
    return out
      .replace(/[ \t]{2,}/g, " ")
      .replace(/\s+"(?![A-Za-z0-9])/g, '"')
      .replace(/\s+([,.])/g, "$1")
      .trim();
  };

  it("strips to a bare label rather than shipping the number", () => {
    const written = repair(REAL_SCENE, ["$59"]);
    expect(written).toContain('a cost line reading "CPR:"');
    expect(written).not.toContain("18.40");
  });

  it("leaves every other quoted string in the scene intact", () => {
    const written = repair(REAL_SCENE, ["$59"]);
    expect(written).toContain('a status pill reading "Learning"');
    expect(written).toContain('a row labelled "Audience: Broad"');
    expect(written).toContain('a step reading "Day 4 of 14"');
  });
});

describe("the repair takes the unit with the number", () => {
  // ⚠️ THE REGRESSION THIS LOCKS. Stripping "$59" out of "$59 / month" left
  // "/ month" standing alone in a shipped ad — a dangling unit that reads worse
  // than the figure it replaced.
  const strip = (text, figs) => {
    let out = text;
    for (const fig of figs) {
      const esc = fig.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`${esc}\\s*(?:\\/\\s*\\w+|per\\s+\\w+|a\\s+month|each|\\/mo\\b)?`, "gi"), "");
    }
    return out.replace(/[ \t]{2,}/g, " ").trim();
  };

  it("leaves no orphaned unit behind", () => {
    expect(strip("the claim set large with $59 / month beneath it", ["$59"]))
      .toBe("the claim set large with beneath it");
    expect(strip("a pill reading $59/mo", ["$59"])).toBe("a pill reading");
    expect(strip("$18.40 per result", ["$18.40"])).toBe("");
  });

  it("leaves an allowed figure and its unit completely alone", () => {
    expect(strip("a pill reading $59 / month", [])).toBe("a pill reading $59 / month");
  });
});

describe("an emptied quote takes its clause with it", () => {
  /**
   * ⚠️⚠️ THE STRIP COMMISSIONED WORSE NUMBERS THAN IT REMOVED.
   *
   * Removing the figure from `a cost line reading "$4.10"` left `a cost line
   * reading ""` — a labelled slot with nothing in it, which is not a repaired
   * scene but an instruction to invent. Dogfooded 2026-08-17: that exact scene
   * rendered "$2,150" and "300% ROAS" in a live ad, performance claims for a
   * product that has never run a campaign. One unsupported number went in and two
   * worse ones came out.
   */
  const tidy = (s) => s
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\s+"(?![A-Za-z0-9])/g, '"')
    .replace(/\s+([,.])/g, "$1")
    .trim()
    .replace(/(?:^|,)\s*[^,.]*?""/g, (m) => (m.startsWith(",") ? "," : ""))
    .replace(/,\s*,/g, ",")
    .replace(/,\s*([.])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .replace(/^\s*,\s*/, "")
    .trim();

  it("drops the whole clause, not just the number", () => {
    const out = tidy('A card with a status pill reading "Active", a cost line reading "", and a bar.');
    expect(out).not.toContain('""');
    expect(out).not.toContain("cost line");
    // The rest of the scene survives intact.
    expect(out).toContain('a status pill reading "Active"');
    expect(out).toContain("and a bar.");
  });

  it("leaves a scene with no emptied quotes completely alone", () => {
    const scene = 'A card with a pill reading "Active" and a row labelled "Audience: Broad".';
    expect(tidy(scene)).toBe(scene);
  });

  it("handles an emptied clause at the very start", () => {
    const out = tidy('A cost line reading "", then a violet bar across the card.');
    expect(out).not.toContain('""');
    expect(out.startsWith(",")).toBe(false);
    expect(out).toContain("then a violet bar");
  });
});
