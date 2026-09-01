import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (p) => readFileSync(join(process.cwd(), "src", p), "utf8");

/**
 * Every place a person can hand us credentials shows them in the SAME order:
 * email fields first, the "or" rule, then Continue with Google.
 *
 * ⚠️ THIS DRIFTED AND NOTHING FAILED. /signup put Google above the email fields
 * on its own reasoning (most people take it, so do not make them read past the
 * slow path) while the login modal and the admin login had the opposite order.
 * Both looked fine alone. The problem only shows up in sequence: a visitor
 * crosses between them in one session, through "Sign up" in the modal and
 * "Already have an account?" on the page, and meets the same act wearing two
 * shapes minutes apart.
 *
 * ⚠️ SOURCE-TEXT ASSERTIONS, ON PURPOSE. The defect is ORDER, and both orders
 * render valid markup. There is also no React testing library here — vitest runs
 * `environment: "node"` deliberately — so there is no render to inspect.
 *
 * If the order should change, change it in all three. That is the whole claim.
 */
describe("email above Google, on every auth surface", () => {
  const surfaces = {
    "the signup form (/signup and the /start modal)":
      "components/features/signup/SignupPage/SignupForm.jsx",
    "the login modal": "components/features/auth/LoginModal/LoginModal.jsx",
    "the admin login": "components/features/admin/AdminLogin/AdminLoginPage.jsx",
  };

  for (const [name, path] of Object.entries(surfaces)) {
    it(`puts the email field above the Google button on ${name}`, () => {
      const src = read(path);

      const emailInput = src.indexOf('type="email"');
      const divider = src.indexOf('<span className="text-xs text-slate">or</span>');
      const google = src.indexOf("<GoogleIcon");

      // Guards, so a rename cannot turn a real regression into a passing -1 < -1.
      expect(emailInput).toBeGreaterThan(-1);
      expect(divider).toBeGreaterThan(-1);
      expect(google).toBeGreaterThan(-1);

      expect(emailInput).toBeLessThan(divider);
      expect(divider).toBeLessThan(google);
    });
  }
});
