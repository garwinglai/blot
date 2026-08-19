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
  const SHORT = { messages: ["Meta ads, handled"], headlines: ["Headline"] };
  const LONG = { messages: [REAL_BODY], headlines: ["Headline"] };

  // ⚠️ Unset is nobody ruling, NOT off. A plan that has said nothing still gets
  // a decision made from its copy — that is the whole point of the setting.
  it("lets the copy decide when nobody has ruled", () => {
    expect(resolveTextPlacement(SHORT)).toMatchObject({ enrol: true, decidedBy: "copy" });
    expect(resolveTextPlacement({ placement: null, ...LONG })).toMatchObject({ enrol: false, decidedBy: "copy" });
    expect(resolveTextPlacement({ placement: { setting: null, decided_by: "blot" }, ...SHORT }))
      .toMatchObject({ enrol: true, decidedBy: "copy" });
  });

  it("says which ads the owner actually changed", () => {
    // ⚠️ The same record is written from the plan and from one ad's own switch.
    expect(resolveTextPlacement({ placement: { setting: true, decided_by: "user", scope: "ad" }, ...SHORT }).reason)
      .toContain("this ad");
    expect(resolveTextPlacement({ placement: { setting: true, decided_by: "user", scope: "campaign" }, ...SHORT }).reason)
      .toContain("every ad");
  });

  it("gives the owner the last word in both directions", () => {
    // On, despite a body far too long for the headline slot — they saw the warning.
    expect(resolveTextPlacement({ placement: { setting: true, decided_by: "user" }, ...LONG }))
      .toMatchObject({ enrol: true, decidedBy: "user" });
    // Off, despite copy that would have passed.
    expect(resolveTextPlacement({ placement: { setting: false, decided_by: "user" }, ...SHORT }))
      .toMatchObject({ enrol: false, decidedBy: "user" });
  });

  it("carries Blot's own reason through to the log and the brief", () => {
    const reason = "Your ads make a financing claim, and a cut-off claim is what Meta rejects.";
    expect(resolveTextPlacement({ placement: { setting: false, decided_by: "blot", reason }, ...SHORT }))
      .toMatchObject({ enrol: false, reason, decidedBy: "blot" });
  });

  // ⚠️ THE ASYMMETRY IS THE POINT. Blot rules at plan time, before a single line
  // of copy exists, so its "yes" is a permission and not a promise.
  it("lets the copy veto Blot's yes, but never Blot's no", () => {
    const yes = { setting: true, decided_by: "blot", reason: "Short brand lines, worth the extra combinations." };
    // Copy that can take it: Blot's call stands.
    expect(resolveTextPlacement({ placement: yes, ...SHORT })).toMatchObject({ enrol: true, decidedBy: "blot" });
    // Copy that cannot: the truncation gate wins and says why in characters.
    const vetoed = resolveTextPlacement({ placement: yes, ...LONG });
    expect(vetoed.enrol).toBe(false);
    expect(vetoed.decidedBy).toBe("copy");
    expect(vetoed.reason).toContain(String(REAL_BODY.length));
    // A "no" needs no permission — keeping words put is always safe.
    expect(resolveTextPlacement({ placement: { setting: false, decided_by: "blot" }, ...SHORT }))
      .toMatchObject({ enrol: false, decidedBy: "blot" });
  });
});
