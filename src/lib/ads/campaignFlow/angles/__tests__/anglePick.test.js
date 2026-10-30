import { describe, it, expect } from "vitest";
import { anglePickSettled, chosenAngles, currentAngleOptions, optionsByLabel } from "../anglePickRecord";
import { renderPhaseBrief } from "../../prompt/phaseBrief";
import { renderOwnAdsDocument } from "../../prompt/renderOwnAdsDocument";
import { PHASES, phaseSettings } from "../../phase";
import { budgetAdCount, budgetSupportsLine } from "../../ownAds/creativePlan";

const option = (label, strategy) => ({
  label, argument: `${label}, argued`, buyer_reason: "because they feel it", angle_strategy: strategy, awareness: "problem_aware",
});

const record = (over = {}) => ({
  version: 1, product_id: "p1", current: 1,
  versions: [{ n: 1, at: "t", options: [option("Money out", "pain"), option("Agency bill", "cost_value")], buyer_read: "Founders running their own Meta ads." }],
  chosen_at: null, chosen_version: null, chosen: [], ...over,
});

const settled = () => record({ chosen_at: "t", chosen_version: 1, chosen: [option("Money out", "pain")] });

describe("the record", () => {
  it("is not settled until something is chosen from the current set", () => {
    expect(anglePickSettled(null)).toBe(false);
    expect(anglePickSettled(record())).toBe(false);
    expect(anglePickSettled(settled())).toBe(true);
  });

  /**
   * ⚠️ CHOSEN MEANS CHOSEN FROM *THIS* VERSION, the same rule the ads' own go follows. A new
   * choice replaces the list, and a pick off the old one would send the build an argument the
   * owner is no longer looking at.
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

/** Owner call 2026-10-28: the angles are talked through in chat, One Blot style, and the picker is gone. */
describe("the angle step, in chat", () => {
  const research = { budget: { ad_capacity: { max_ads: 3 } } };
  const brief = renderPhaseBrief(PHASES.ANGLE_PICK, { research });

  it("thinks the buyers through first, on One Blot's own rules", () => {
    expect(brief).toMatch(/In your thinking, work out the different people who buy this/);
    expect(brief).toMatch(/at least two angles are buyers or moments \[THE CLIENT\] never mentions/);
    expect(brief).toMatch(/bullets, never numbers, each opening with a short bold name/);
  });

  it("records the choice with one tool, and prints nothing of a menu", () => {
    expect(brief).toMatch(/call choose_campaign_angles once with every chosen angle/);
    expect(brief).not.toMatch(/propose_angle_options|record_angle_choice|add_angle_options|show_angle_picker|checklist/);
  });

  it("streams at high effort with nothing forced or composed", () => {
    expect(phaseSettings(PHASES.ANGLE_PICK, {})).toMatchObject({ effortTier: "high", mustCall: null, composes: false, forcedModel: "claude-sonnet-5" });
  });

  // Owner call 2026-10-28: the count is said at the ads question, and each list asks for that many.
  it("ends every list by asking them to pick what the budget supports", () => {
    const priced = { intake: { daily_budget_cents: 5000, currency: "USD" } };
    const brief = renderPhaseBrief(PHASES.ANGLE_PICK, { research: priced });
    expect(brief).toContain(`end every list by asking them to pick ${budgetAdCount(priced)}`);
    expect(brief).not.toContain("Open your first list");
  });
});

/** Owner call 2026-10-28: the ads question is where the owner first hears how many ads the budget supports. */
describe("the ads question says how many", () => {
  const priced = { intake: { daily_budget_cents: 5000, currency: "USD" } };
  const n = budgetAdCount(priced);

  it("counts in code, in their money, and leaves room for more", () => {
    expect(budgetSupportsLine(priced)).toBe(`Your $50 a day supports ${n} ads well, so I'd plan on ${n}. You can run more if you want.`);
    expect(budgetSupportsLine(null)).toBe("Your budget supports 2 ads well, so I'd plan on 2. You can run more if you want.");
  });

  it("puts the count under the question, in the assembled message and in the brief", () => {
    const doc = renderOwnAdsDocument({ research: priced });
    expect(doc.indexOf(budgetSupportsLine(priced))).toBeGreaterThan(doc.indexOf("Do you have any ad images"));
    expect(renderPhaseBrief(PHASES.OWN_ADS, { research: priced })).toContain(budgetSupportsLine(priced));
    expect(renderPhaseBrief(PHASES.OWN_ADS, { research: priced, ownAds: { asked_at: "t" } })).toContain(budgetSupportsLine(priced));
  });
});
