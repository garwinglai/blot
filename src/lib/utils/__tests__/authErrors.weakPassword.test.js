import { describe, it, expect } from "vitest";
import { getAuthErrorMessage, weakPasswordMessage, PASSWORD_RULE_HINT } from "../authErrors";

/**
 * "Password is too weak" told the reader to do the one thing that cannot help.
 *
 * ⚠️ THE STRINGS BELOW ARE REAL, CAPTURED FROM THE LIVE PROJECT on 2026-09-06 by
 * submitting deliberately-failing passwords to /auth/v1/signup. They are not
 * invented fixtures, which matters because the whole defect was a message
 * written from an assumption about the policy rather than from what the server
 * actually says.
 *
 * ⚠️ THE THIRD RULE IS THE POINT. Leaked-password protection is ON, so a long,
 * mixed, genuinely strong password is still refused if it appears in a public
 * breach. Under the old generic message that reader adds another character,
 * gets refused again, and has no way to learn why. It is also the only rule
 * that cannot be printed in advance.
 */
const LIVE = {
  everything: "Password should be at least 8 characters. Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789. Password is known to be weak and easy to guess, please choose a different one.",
  charsAndPwned: "Password should contain at least one character of each: abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ, 0123456789. Password is known to be weak and easy to guess, please choose a different one.",
  pwnedOnly: "Password is known to be weak and easy to guess, please choose a different one.",
};

describe("a weak-password refusal names what to change", () => {
  it("never falls back to the generic line for a real refusal", () => {
    for (const message of Object.values(LIVE)) {
      const out = getAuthErrorMessage({ code: "weak_password", message }, "signup");
      expect(out.message).not.toBe("Password is too weak");
      expect(out.code).toBe("weak_password");
    }
  });

  it("says breach reuse plainly, and never folds it into 'use X and Y'", () => {
    // Adding a digit to a leaked password leaves it leaked, so this must read as
    // a different act rather than another box to tick.
    const out = weakPasswordMessage({ code: "weak_password", message: LIVE.pwnedOnly });
    expect(out).toContain("public data breach");
    expect(out).toContain("not used on another site");
    expect(out).not.toMatch(/^Use /);
  });

  it("states the fixable rules first when both kinds of failure arrive at once", () => {
    const out = weakPasswordMessage({ code: "weak_password", message: LIVE.everything });
    expect(out).toContain("at least 8 characters");
    expect(out).toContain("a letter and a number");
    expect(out).toContain("public data breach");
    expect(out.indexOf("Use ")).toBeLessThan(out.indexOf("public data breach"));
  });

  it("does not claim a length problem the server never reported", () => {
    const out = weakPasswordMessage({ code: "weak_password", message: LIVE.charsAndPwned });
    expect(out).not.toContain("8 characters");
    expect(out).toContain("a letter and a number");
  });

  it("reads supabase-js's reasons array when that is what arrived instead", () => {
    // The REST body carries the prose and the JS client carries the array;
    // which one is populated depends on the client version, so both are read.
    const out = weakPasswordMessage({ code: "weak_password", message: "", reasons: ["length", "pwned"] });
    expect(out).toContain("at least 8 characters");
    expect(out).toContain("public data breach");
  });

  it("catches the refusal even when the code is missing", () => {
    // GoTrue has returned this as a bare 422 with prose and no error_code.
    const out = getAuthErrorMessage({ message: LIVE.everything }, "signup");
    expect(out.code).toBe("weak_password");
    expect(out.message).toContain("at least 8 characters");
  });

  it("leaves every other error alone", () => {
    expect(getAuthErrorMessage({ code: "email_exists" }, "signup").message)
      .toBe("An account with this email already exists");
    expect(getAuthErrorMessage({ code: "invalid_credentials" }, "signin").message)
      .toBe("Invalid email or password");
  });
});

/**
 * The rules a reader can satisfy in advance are stated in advance, and both
 * signup surfaces state them from this one constant.
 */
describe("the up-front hint", () => {
  it("matches the two rules that are knowable before submitting", () => {
    expect(PASSWORD_RULE_HINT).toContain("8 characters");
    expect(PASSWORD_RULE_HINT).toContain("a letter and a number");
    // Breach reuse is deliberately absent: it is not a rule anyone can apply
    // while typing, and listing it would read as "do not pick a bad password".
    expect(PASSWORD_RULE_HINT.toLowerCase()).not.toContain("breach");
  });
});
