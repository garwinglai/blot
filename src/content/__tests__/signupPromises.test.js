import { describe, it, expect } from "vitest";
import { SIGNUP } from "../signup";
import { TRIAL_DAYS } from "@/lib/billing/trial";

/**
 * /signup is the last onboarding step and makes promises to an owner-operator
 * who already runs Meta ads. An unbacked claim here reads as a toy.
 */

describe("the signup form's promise", () => {
  /** The trial length in the copy is the same TRIAL_DAYS that billing enforces. */
  it("quotes the same number of days the gate actually enforces", () => {
    for (const line of [SIGNUP.form.sub, SIGNUP.form.subFallback]) {
      expect(line.toLowerCase(), line).toContain(`${TRIAL_DAYS} day free trial`);
    }
  });

  /**
   * Signup comes after the brand and landing page audit, so offering that audit
   * here promises work the reader has already watched us do.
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
