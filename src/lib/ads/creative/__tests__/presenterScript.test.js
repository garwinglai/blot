/**
 * A presenter may present. A presenter may not testify.
 *
 * The stakes are legal rather than aesthetic: 16 CFR 465 bans testimonials that
 * misrepresent being from someone who does not exist. So the cases that matter most
 * here are the ALLOWED ones — a matcher that flags ordinary spokesperson copy gets
 * disabled by whoever hits it on a Tuesday, and then nothing is checked at all.
 */

import { describe, it, expect } from "vitest";
import { checkPresenterScript, presenterScriptGuidance } from "../presenterScript";

const flagged = (s) => checkPresenterScript(s).ok === false;

describe("testimony a generated presenter cannot give", () => {
  const cases = [
    "I've had mine six months and my dog loves it.",
    "I bought this for my puppy and never looked back.",
    "We tried everything before we found this.",
    "This changed my life.",
    "Mine arrived in two days.",
    "I love it, honestly the best thing I own.",
    "After three months of using it, still perfect.",
    "As a customer, I can say it holds up.",
    "It really works for me.",
    "My honest review: worth it.",
    "My dog loves his.",
  ];
  for (const c of cases) {
    it(`flags: ${c}`, () => expect(flagged(c)).toBe(true));
  }

  it("gives a reason and quotes what it matched, so the rewrite is possible", () => {
    const out = checkPresenterScript("I bought mine last spring.");
    expect(out.ok).toBe(false);
    expect(out.reasons.length).toBeGreaterThan(0);
    expect(out.matched.length).toBeGreaterThan(0);
  });

  it("explains the WHY rather than just refusing", () => {
    const out = checkPresenterScript("I've had mine for months.");
    const msg = presenterScriptGuidance(out);
    expect(msg).toMatch(/FTC/);
    expect(msg).toMatch(/spokesperson voice/);
    // Says what IS allowed — a rule with no exit is a rule people route around.
    expect(msg).toMatch(/real customer/i);
  });
});

describe("presenting, which is allowed", () => {
  const cases = [
    "The Ellie Pad is machine washable. No more tossing disposables.",
    "Three sizes, and it goes straight in the wash.",
    "Here's how it works.",
    "Let me show you the pattern up close.",
    "I'll show you how it folds.", // first person, but presenting not testifying
    "We designed it to go in the wash.", // the BRAND speaking about its product
    "Tired of tossing another disposable pad?",
    "It holds up to eight cups.",
    "Wash it. Reuse it. Keep your home cleaner.",
    "Your dog gets a bed that lasts.",
  ];
  for (const c of cases) {
    it(`allows: ${c}`, () => expect(flagged(c)).toBe(false));
  }
});

describe("edges", () => {
  it("treats an empty script as nothing to check", () => {
    expect(checkPresenterScript("").ok).toBe(true);
    expect(checkPresenterScript("   ").ok).toBe(true);
    expect(checkPresenterScript(null).ok).toBe(true);
  });

  it("catches testimony buried mid-script, not just at the start", () => {
    expect(flagged("The pad is washable and reusable. I've had mine since March.")).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(flagged("I BOUGHT MINE LAST YEAR")).toBe(true);
  });
});
