import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { SIGNUP } from "@/content/signup";

const read = (p) => readFileSync(join(process.cwd(), "src", p), "utf8");

/**
 * The signup step on /start and the /signup page are ONE design.
 *
 * ⚠️ THEY DRIFTED ONCE AND NOBODY NOTICED UNTIL SOMEONE LOOKED AT BOTH. The
 * /start step rendered a bespoke grid of example ads under its own headline, so
 * the two surfaces had different proof, different copy, and only one of them
 * carried "500+ campaigns built on Blot". Nothing failed. They were simply two
 * pages wearing the same name, and the only way to find out was to open them
 * side by side.
 *
 * ⚠️ SOURCE-TEXT ASSERTIONS BECAUSE THE DEFECT IS "WHICH COMPONENT", NOT "WHAT
 * OUTPUT". Both versions rendered valid, good-looking markup. There is also no
 * React testing library in this repo (vitest runs `environment: "node"`, on
 * purpose) so a render test is not available to compare them.
 */
describe("the signup step reuses the signup page, it does not imitate it", () => {
  const leadFlow = read("components/features/onboarding/LeadFlow/LeadFlow.jsx");

  /**
   * ⚠️ THE SIGNUP STEP IS A MODAL NOW, NOT A COLUMN SWAP. It used to replace
   * both halves of /start with the signup page's own layout — an in-place swap
   * rather than a navigation, but visually identical to leaving, which put the
   * analysis they were signing up FOR behind the form asking for it. So
   * ProofColumn is gone from this screen: the report is the proof here, and it
   * is already on screen.
   *
   * What still must not drift is the FORM. One signup form, two frames.
   */
  it("renders the real SignupForm rather than a second one", () => {
    const modal = read("components/features/onboarding/LeadFlow/LeadSignupModal.jsx");
    expect(modal).toContain('from "@/components/features/signup/SignupPage/SignupForm"');
    expect(modal).toContain('variant="modal"');
    // The form owns the auth wiring. A copy here would be two places to fix a
    // bug and two promises above the same button.
    expect(modal).not.toMatch(/useEmailAuth|useGoogleAuth|signInWithGoogle/);
  });

  it("opens over the report instead of replacing it", () => {
    expect(leadFlow).toContain("<LeadSignupModal");
    // The left column is the report, unconditionally — no phase branch left.
    expect(leadFlow).not.toContain('phase === "signup"');
  });

  it("keeps the report at 2:1 against the conversation", () => {
    // No longer a claim about matching /signup — that page's proportions are its
    // own now. This is the report-to-chat split, which is a different decision.
    expect(leadFlow).toContain("lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]");
  });

  it("carries the headline rather than one written for /start", () => {
    // ⚠️ The claim itself is UNVERIFIED and content/signup.js says so, with a
    // `headlineFallback` that claims nothing. This asserts the two surfaces say
    // the SAME thing, not that this thing is true.
    expect(SIGNUP.headline).toBe("500+ campaigns built on Blot");
    for (const file of ["ProofColumn", "ProofBand"]) {
      expect(read(`components/features/signup/SignupPage/${file}.jsx`)).toContain("SIGNUP.headline");
    }
    // No headline of its own anywhere in the lead flow's signup step.
    expect(leadFlow).not.toContain("Next, ads for");
  });
});

/**
 * The industry gate opens on Blot's own answer, not on an empty field.
 *
 * ⚠️ THE FAILURE WAS INVISIBLE AND EXPENSIVE. Blot classifies the industry
 * during the brand read (a paid model call), the value lands on
 * `brand.analysis.industry`, and LeadFlow passes it in correctly. The modal
 * still showed "Select industry..." because it captured the prop in a
 * `useState` INITIALIZER while mounted behind a running analysis — so the
 * classification was made, stored, handed over, and then thrown away by one
 * line, with nothing failing.
 *
 * ⚠️ THIS FIELD DECLARES META'S SPECIAL AD CATEGORIES. Credit, employment,
 * housing and politics have their own targeting rules, so a wrong answer here is
 * a policy violation against a real ad account rather than a worse
 * recommendation. Making the reader retype an answer Blot already has is how a
 * careless one gets picked.
 */
describe("the industry gate", () => {
  const modal = read("components/features/onboarding/ConfirmIndustryModal.jsx");
  const leadFlow = read("components/features/onboarding/LeadFlow/LeadFlow.jsx");

  it("is handed the classification the brand read produced", () => {
    expect(leadFlow).toContain("initialIndustry={lead?.brand?.analysis?.industry");
  });

  it("reads it when the modal OPENS, not when it mounts", () => {
    // The mount happens behind a running analysis, when there is nothing to read.
    expect(modal).toContain("wasOpen");
    expect(modal).toContain("if (open && !wasOpen.current)");
    expect(modal).toContain("setIndustry(initialIndustry");
  });

  it("still makes them confirm it", () => {
    // A prefilled answer is not a confirmed one, and a tick must never carry
    // over from a previous open onto a different guess.
    expect(modal).toContain("setConfirmed(false)");
    expect(modal).toContain("needsConfirmation");
    expect(modal).toContain("Boolean(industry) && confirmed");
  });
});
