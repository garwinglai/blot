import { describe, it, expect } from "vitest";
import { SIGNUP } from "../signup";

/**
 * ⚠️ THIS FILE MAKES PROMISES TO STRANGERS, AND TWO OF THEM ARE EASY TO GET
 * WRONG AGAIN.
 *
 * /signup is the LAST step now. By the time someone reads it, Blot has already
 * read their brand and their landing page and is holding the fixes behind the
 * form. The reader is an owner-operator who already runs Meta ads and is
 * actively shopping, so an unbacked claim here does not read as marketing, it
 * reads as the tell that this is a toy.
 */

describe("the signup form's promise", () => {
  /**
   * ⚠️⚠️ THE COPY NOW PROMISES A 7 DAY TRIAL AND BILLING DOES NOT IMPLEMENT ONE.
   *
   * This test used to assert the opposite, that the word "trial" never appeared,
   * because the trial was asked for and deliberately deferred until after the
   * onboarding-first work. The copy was then changed on the user's explicit
   * instruction while billing stayed exactly where it was. So the guard is
   * INVERTED rather than deleted: it now holds the gap open instead of holding
   * the copy back.
   *
   * ⚠️ WHAT TO DO WITH IT. When the trial genuinely ships in Stripe, delete this
   * test in the same commit as the billing change. If the trial is abandoned
   * instead, this test names the two lines to revert. Deleting it while the gap
   * is still open is the failure mode it exists to catch.
   *
   * The product today: free credits, then the paywall. No `trial_period_days`
   * exists anywhere in billing.
   */
  it("promises a trial that billing does not yet honour", () => {
    for (const line of [SIGNUP.form.sub, SIGNUP.form.subFallback]) {
      expect(line.toLowerCase(), line).toContain("7 day free trial");
    }
  });

  /**
   * ⚠️ THE OFFER BECAME A COLLECTION WHEN SIGNUP MOVED LAST. "Get a free brand
   * and landing page audit when you sign up" is now a promise about work the
   * reader has just finished watching us do, which reads as a form that was not
   * paying attention.
   */
  it("does not offer an audit the reader has already been given", () => {
    expect(SIGNUP.form.sub.toLowerCase()).not.toMatch(/get a free .*audit/);
  });

  /**
   * The visitor who typed /signup directly has no analysis waiting, so the
   * default line would promise them recommendations that do not exist. Both
   * halves have to be present for SignupForm to pick between them.
   */
  it("carries a fallback for a visitor who skipped onboarding", () => {
    expect(SIGNUP.form.subFallback).toBeTruthy();
    expect(SIGNUP.form.subFallback).not.toBe(SIGNUP.form.sub);
  });

  it("keeps the house punctuation rules", () => {
    for (const line of [SIGNUP.form.sub, SIGNUP.form.subFallback, SIGNUP.form.title]) {
      expect(line, line).not.toMatch(/[—;]/);
    }
  });
});
