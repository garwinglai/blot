import { describe, it, expect } from "vitest";
import {
  saidBlotPicks, anglePickSettled, chosenAngles, currentAngleOptions, optionsByLabel, blotPicksLabel,
} from "../anglePickRecord";
import { renderAngleOptionsDocument, angleCount } from "../../prompt/renderAngleOptionsDocument";
import { checkAngleOptions } from "@/lib/ai/agents/blot/simple/proposeAngleOptions";
import { renderPhaseBrief } from "../../prompt/phaseBrief";
import { PHASES, phaseSettings } from "../../phase";

const option = (label, strategy) => ({
  label, argument: `${label}, argued`, buyer_reason: "because they feel it", angle_strategy: strategy, awareness: "problem_aware",
});

const record = (over = {}) => ({
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, at: "t", options: [option("Money out", "pain"), option("Agency bill", "cost_value")], buyer_read: "Founders running their own Meta ads." }],
  chosen_at: null, chosen_version: null, chosen: [], ...over,
});

const settled = () => record({ chosen_at: "t", chosen_version: 1, chosen: [option("Money out", "pain")] });

describe("the hand-it-back tab", () => {
  /**
   * ⚠️ MATCHED, NEVER INTERPRETED. The one answer an owner gives with a tap is the one that
   * must not depend on a model noticing it — the loop creativesRecord was written about.
   */
  it("reads the count off the label it prints", () => {
    expect(saidBlotPicks(blotPicksLabel(2))).toBe(2);
    expect(saidBlotPicks(blotPicksLabel(1))).toBe(1);
    expect(saidBlotPicks("have blot select 3")).toBe(3);
    expect(saidBlotPicks("Have Blot pick 2.")).toBe(2);
  });

  it("is not fooled by a sentence that merely mentions it", () => {
    expect(saidBlotPicks("can you have blot select 2 of these for me")).toBe(null);
    expect(saidBlotPicks("I'll take 2")).toBe(null);
    expect(saidBlotPicks("")).toBe(null);
    expect(saidBlotPicks(null)).toBe(null);
  });
});

describe("the record", () => {
  it("is not settled until something is chosen from the current set", () => {
    expect(anglePickSettled(null)).toBe(false);
    expect(anglePickSettled(record())).toBe(false);
    expect(anglePickSettled(settled())).toBe(true);
  });

  /**
   * ⚠️ CHOSEN MEANS CHOSEN FROM *THIS* VERSION, the same rule the ads' own go follows.
   * Asking for different options replaces the list, and a pick off the old one would send
   * the ads step an argument the owner is no longer looking at.
   */
  it("reopens when a different set of options replaces the one they picked from", () => {
    const stale = { ...settled(), current: 2, versions: [...settled().versions, { n: 2, at: "t", options: [] }] };
    expect(anglePickSettled(stale)).toBe(false);
    expect(chosenAngles(stale)).toEqual([]);
  });

  it("hands back what was chosen, and nothing while it is open", () => {
    expect(chosenAngles(settled())).toEqual([option("Money out", "pain")]);
    expect(chosenAngles(record())).toEqual([]);
  });

  it("finds an option by its label, however it was cased or spaced", () => {
    expect(optionsByLabel(record()).get("money out")?.angle_strategy).toBe("pain");
    expect(currentAngleOptions(record())?.options).toHaveLength(2);
    expect(currentAngleOptions(null)).toBe(null);
  });
});

describe("the options themselves", () => {
  /**
   * ⚠️ THE ONE CHECK, DELIBERATELY. Owner call 2026-09-23: the flow is over-gated, and the
   * step whose whole purpose is "show me options" must not grow another eleven of them.
   * Two options arguing the same motivation is the single failure that makes the step
   * pointless, because then there was never a choice to make.
   */
  it("passes a set that reaches for different motivations", () => {
    expect(checkAngleOptions([option("a", "pain"), option("b", "cost_value"), option("c", "mechanism")])).toEqual([]);
  });

  it("sends back a set that argues one thing twice", () => {
    const [err] = checkAngleOptions([option("a", "pain"), option("b", "pain")]);
    expect(err).toContain("one argument written twice");
  });

  it("sends back two options the owner could not tell apart", () => {
    const [err] = checkAngleOptions([option("Same words", "pain"), option("same words", "cost_value")]);
    expect(err).toContain("repeats an earlier option's wording");
  });

  it("says nothing about wording, order, or whether an argument is any good", () => {
    const rambling = { ...option("A very long label that nobody would ever write on a bullet", "pain"), argument: "x".repeat(400) };
    expect(checkAngleOptions([rambling, option("b", "offer")])).toEqual([]);
  });
});

describe("the message the owner reads", () => {
  const research = (maxAds) => ({ sections: {}, intake: { daily_budget_cents: 5000 }, __maxAds: maxAds });

  it("prints every option, numbered, with the hand-it-back tab", () => {
    const doc = renderAngleOptionsDocument({ anglePick: record(), research: null });
    expect(doc).toContain("Founders running their own Meta ads.");
    expect(doc).toContain("1. **Money out**");
    expect(doc).toContain("2. **Agency bill**");
    expect(doc).toContain("/action/say?text=");
    expect(doc).toContain("Have Blot select");
  });

  /**
   * ⚠️ EMPTY RATHER THAN A BARE MENU. runBlot falls back to what Blot actually said when
   * this returns nothing, which is how a turn that answers a question gets to answer it
   * instead of printing the same five bullets again.
   */
  it("says nothing when no options are on record", () => {
    expect(renderAngleOptionsDocument({ anglePick: null })).toBe("");
    expect(renderAngleOptionsDocument({ anglePick: { versions: [] } })).toBe("");
  });

  /**
   * ⚠⚠ THE CEILING IS IN ADS AND THIS LINE WAS SPENDING IT AS ANGLES. `angleCount` returns
   * `max_ads`, and the sentence called it an angle count — so an owner on $50/day was told
   * "2 angles", picked two, and the ads step wrote two executions of each. Four ads on a
   * budget that reads two. Owner, 2026-09-25: "says budget cleanly supports 2, then why
   * does blot offer 4 ads?" The number was right; the unit was not.
   */
  it("names the ceiling in ads, not in angles", () => {
    const doc = renderAngleOptionsDocument({ anglePick: record(), research: research(2) });
    expect(doc).toMatch(/Your budget reads about \*\*\d+ ads?\*\*/);
    expect(doc).toContain("Fewer angles means more executions of the ones you keep");
  });

  /**
   * ⚠ "ONE AD EACH" IS ONLY TRUE WHEN THE ANGLES USE UP THE ADS. Two options against a
   * budget that reads five ads is not one ad each, and saying so would repeat the unit
   * error one layer down. `angleCount` caps angles at ads, so these are the only two cases.
   */
  it("only claims one ad each when the angles use up the budget", () => {
    const many = { ...record(), versions: [{ ...record().versions[0], options: Array.from({ length: 9 }, (_, i) => option(`Angle ${i}`, "pain")) }] };
    const roomy = renderAngleOptionsDocument({ anglePick: record(), research: research(2) });
    const tight = renderAngleOptionsDocument({ anglePick: many, research: research(2) });

    expect(roomy).toContain("with room for more than one ad each");
    expect(roomy).not.toContain(", one ad each");
    expect(tight).toContain(", one ad each");
    expect(tight).not.toContain("room for more than one ad each");
  });

  it("falls back to the angle count alone when the budget reads nothing", () => {
    const doc = renderAngleOptionsDocument({ anglePick: record(), research: null });
    expect(doc).toMatch(/Your budget reads \*\*\d+ angles?\*\* cleanly/);
  });

  /**
   * ⚠ IT HAS TO SAY WHAT IT IS. The buyer read was printed as a bare paragraph, so the
   * message opened with an unattributed description of a founder and the owner had to work
   * out it was Blot's read of THEIR buyer. Owner: "it talks about it randomly without
   * prefacing it".
   */
  it("prefaces the buyer read instead of opening on it cold", () => {
    const doc = renderAngleOptionsDocument({ anglePick: record(), research: null });
    expect(doc).toContain("Here's the buyer I'm writing these for.");
    expect(doc.indexOf("Here's the buyer")).toBeLessThan(doc.indexOf("Founders running their own Meta ads."));
  });

  // The menu is assembled, so what they just said can only be acknowledged from the record.
  it("opens on what they just said, and says what an angle is for before the list", () => {
    const base = record();
    base.versions[0].heard = "No images, so I'll make every picture myself.";
    const doc = renderAngleOptionsDocument({ anglePick: base, research: research(2) });
    expect(doc.indexOf("No images, so I'll make")).toBe(0);
    expect(doc).toContain("An angle is the reason an ad gives this buyer to act");
    expect(doc).toContain("Each ad needs enough spend behind it for its results to mean something");
    expect(doc.indexOf("An angle is the reason")).toBeLessThan(doc.indexOf("1. **Money out**"));
  });

  it("never asks for more angles than there are options", () => {
    expect(angleCount(null, 2)).toBeLessThanOrEqual(2);
    expect(angleCount(null, 5)).toBeGreaterThanOrEqual(1);
    expect(angleCount(research(9), 3)).toBe(3);
  });
});

describe("the step's own brief", () => {
  it("asks for the menu before any options exist, and forces the tool", () => {
    const brief = renderPhaseBrief(PHASES.ANGLE_PICK, { anglePick: null });
    expect(brief).toContain("propose_angle_options");
    expect(brief).toMatch(/no hooks/i);
    expect(phaseSettings(PHASES.ANGLE_PICK, { anglePick: null }).mustCall).toBe("propose_angle_options");
  });

  /**
   * ⚠️ NO FORCED TOOL ONCE THE LIST IS UP. The owner is choosing, and a turn made to call a
   * tool would answer "what does cost_value mean?" by replacing all five options.
   */
  it("lets the owner talk once the options are up", () => {
    const brief = renderPhaseBrief(PHASES.ANGLE_PICK, { anglePick: record() });
    expect(brief).toContain("record_angle_choice");
    expect(brief).toMatch(/just answer it/i);
    expect(phaseSettings(PHASES.ANGLE_PICK, { anglePick: record() }).mustCall).toBe(null);
  });
});

describe("what the ads step is handed", () => {
  /**
   * ⚠️ WITHOUT THIS THE MENU IS DECORATION. The owner picks two arguments and the ads step,
   * which has always invented its own, writes something else. This is the link that makes
   * the new step mean anything.
   */
  it("carries every chosen angle into the ads step's brief", () => {
    const brief = renderPhaseBrief(PHASES.ANGLES, { angles: null, anglePick: settled() });
    expect(brief).toContain("THE ANGLES THE OWNER CHOSE");
    expect(brief).toContain("Money out");
    expect(brief).toContain("pain");
    expect(brief).toContain("because they feel it");
  });

  it("says nothing extra when no angles were chosen", () => {
    const brief = renderPhaseBrief(PHASES.ANGLES, { angles: null, anglePick: null });
    expect(brief).not.toContain("THE ANGLES THE OWNER CHOSE");
    expect(brief.length).toBeGreaterThan(0);
  });

  // It is context, not a gate: a revision turn is about the ads on record, and repeating
  // the agreed arguments there would compete with the set being revised.
  it("drops out once a set of ads exists", () => {
    const brief = renderPhaseBrief(PHASES.ANGLES, { angles: { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, ads: [] }] }, anglePick: settled() });
    expect(brief).not.toContain("THE ANGLES THE OWNER CHOSE");
  });
});
