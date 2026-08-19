import { describe, it, expect } from "vitest";
import { decideTextPlacement, resolveTextPlacement, HEADLINE_SLOT_CHARS } from "../textPlacement";

// A real Blot primary text: hook, payoff, proof, ask.
const REAL_BODY =
  "Running Meta ads yourself eats the week. Blot writes the angles, builds the campaign and watches "
  + "the spend, for $59 a month. Start free.";
const REAL_HEADLINE = "Agency-level Meta ads, handled";

describe("decideTextPlacement", () => {
  it("keeps a real primary text out of the headline slot", () => {
    const { enrol, reason } = decideTextPlacement({
      messages: [REAL_BODY],
      headlines: [REAL_HEADLINE],
    });
    expect(enrol).toBe(false);
    // The reason has to name the actual number — "it might not fit" is not a
    // reason anyone can check.
    expect(reason).toContain(String(REAL_BODY.length));
  });

  it("allows the swap when every line fits either slot", () => {
    const { enrol } = decideTextPlacement({
      messages: ["Meta ads, handled for $59", "Your ads, run by Blot"],
      headlines: ["Agency output, no agency bill"],
    });
    expect(enrol).toBe(true);
  });

  // ⚠️ The gate is the LONGEST body, not the first. Meta picks between the
  // wordings, so one over-long alternate is enough to show a truncated ad.
  it("judges the longest wording, not the approved one", () => {
    const { enrol } = decideTextPlacement({
      messages: ["Short and safe", REAL_BODY],
      headlines: ["Agency output, no agency bill"],
    });
    expect(enrol).toBe(false);
  });

  it("sits exactly on the slot length without tipping over", () => {
    const exact = "x".repeat(HEADLINE_SLOT_CHARS);
    expect(decideTextPlacement({ messages: [exact], headlines: ["Headline"] }).enrol).toBe(true);
    expect(decideTextPlacement({ messages: [`${exact}y`], headlines: ["Headline"] }).enrol).toBe(false);
  });

  it("says no when a line is missing rather than guessing", () => {
    expect(decideTextPlacement({ messages: [], headlines: ["Headline"] }).enrol).toBe(false);
    expect(decideTextPlacement({ messages: ["Short"], headlines: ["  "] }).enrol).toBe(false);
    expect(decideTextPlacement().enrol).toBe(false);
  });
});

describe("resolveTextPlacement", () => {
  // ⚠️ Unset is Blot's call, NOT off. A plan that has said nothing still gets a
  // decision made from its copy — that is the whole point of the setting.
  it("decides from the copy when the plan has said nothing", () => {
    const unset = resolveTextPlacement({ messages: ["Meta ads, handled"], headlines: ["Headline"] });
    expect(unset).toMatchObject({ enrol: true, decidedBy: "blot" });
    const withNull = resolveTextPlacement({ setting: null, messages: [REAL_BODY], headlines: ["Headline"] });
    expect(withNull).toMatchObject({ enrol: false, decidedBy: "blot" });
  });

  it("lets the owner overrule the copy in either direction", () => {
    // On, despite a body far too long for the headline slot.
    expect(resolveTextPlacement({ setting: true, messages: [REAL_BODY], headlines: ["Headline"] }))
      .toMatchObject({ enrol: true, decidedBy: "user" });
    // Off, despite copy that would have passed.
    expect(resolveTextPlacement({ setting: false, messages: ["Short"], headlines: ["Headline"] }))
      .toMatchObject({ enrol: false, decidedBy: "user" });
  });
});
