import { describe, it, expect } from "vitest";
import { SIGNUP } from "../signup";
import { TRIAL_DAYS } from "@/lib/billing/trial";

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
   * ⚠️ THIS TEST CHANGED JOBS ON 2026-08-31 AND THAT IS THE POINT.
   *
   * It began as "the copy must never say trial" (billing had none). It was then
   * INVERTED into "the copy promises a trial billing does not honour" — a
   * deliberate marker holding a known gap open so it could not close quietly,
   * with instructions to delete it once the trial shipped.
   *
   * The trial shipped. Rather than delete it, the guard is now pointed at
   * something permanently worth checking: the number in the copy and the number
   * the gate enforces are the same number. TRIAL_DAYS is what spendGate counts,
   * so a change to one and not the other fails here instead of on a customer's
   * day eight.
   *
   * The other three tests in this file were never about the trial and stay as
   * they are.
   */
  it("quotes the same number of days the gate actually enforces", () => {
    for (const line of [SIGNUP.form.sub, SIGNUP.form.subFallback]) {
      expect(line.toLowerCase(), line).toContain(`${TRIAL_DAYS} day free trial`);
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
