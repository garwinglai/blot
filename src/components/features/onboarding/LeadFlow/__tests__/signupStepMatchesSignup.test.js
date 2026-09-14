import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { SIGNUP } from "@/content/signup";

const read = (p) => readFileSync(join(process.cwd(), "src", p), "utf8");

/**
 * Source with comments stripped, for assertions about what the code does. The
 * comments in these files name the calls they forbid, so a raw match would flag
 * the warning itself.
 */
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/**
 * The signup step on /start and the /signup page share one design: the same
 * proof, copy and headline.
 *
 * Source-text assertions, because the defect is which component renders, and
 * vitest runs `environment: "node"` with no React testing library.
 */
describe("the signup step reuses the signup page, it does not imitate it", () => {
  const leadFlow = read("components/features/onboarding/LeadFlow/LeadFlow.jsx");

  /**
   * The signup step is a drawer that rises inside the chat column, so the report
   * stays on screen and never dims. It asks the choice before anything typed,
   * unlike SignupForm, but the auth wiring goes through the shared hooks and the
   * copy comes from content/signup.js. Those two must not fork.
   */
  it("wires auth through the shared hooks rather than reaching for supabase", () => {
    for (const file of ["SignupChoice", "EmailSignupForm"]) {
      const src = code(`components/features/onboarding/LeadFlow/SignupDrawer/${file}.jsx`);
      // useEmailAuth carries the emailRedirectTo callback URL, the empty
      // `identities` check that turns a silent no-op into "email_exists", and
      // the shared error vocabulary. A local call would lose all three and look
      // identical doing it.
      expect(src).not.toMatch(/createClient|supabase\.auth/);
      expect(src).toMatch(/useEmailAuth|useGoogleAuth/);
    }
  });

  it("makes the same promise as /signup, from the same file", () => {
    const choice = read("components/features/onboarding/LeadFlow/SignupDrawer/SignupChoice.jsx");
    expect(choice).toContain('from "@/content/signup"');
    expect(choice).toContain("SIGNUP.form.title");
    expect(choice).toContain("SIGNUP.form.sub");
  });

  it("asks which door before it asks for anything typed", () => {
    const choice = read("components/features/onboarding/LeadFlow/SignupDrawer/SignupChoice.jsx");
    // The email fields live behind the reveal.
    expect(choice).toContain("emailOpen");
    expect(choice).toContain("setEmailOpen(true)");
    // ...and Google survives the reveal. Swapping the screen for the email form
    // would hide the fast path behind a back button on the last step.
    expect(choice).toContain("signInWithGoogle");
  });

  it("rises inside the chat column and takes the viewport on mobile", () => {
    const drawer = read("components/features/onboarding/LeadFlow/SignupDrawer/SignupDrawer.jsx");
    // `lg:absolute` binds it to the chat column's box; `fixed` owns the screen
    // below lg, where the columns are stacked and there is no chat side to
    // rise inside. Both halves are load-bearing.
    expect(drawer).toContain("fixed inset-0");
    expect(drawer).toContain("lg:absolute");
    // The column has to be the positioning context, and has to clip the travel.
    expect(leadFlow).toContain("relative flex min-h-0 flex-col lg:overflow-hidden");
    // A scrim would argue against the form by dimming the reason for it.
    expect(drawer).not.toMatch(/bg-black\/|bg-coal\/\d+ backdrop-blur/);
  });

  it("opens over the report instead of replacing it", () => {
    expect(leadFlow).toContain("<SignupDrawer");
    // Inside the chat column, which in this file means before the industry gate
    // — that one is still a dialog over the whole workspace, deliberately.
    expect(leadFlow.indexOf("<SignupDrawer")).toBeLessThan(
      leadFlow.indexOf("<ConfirmIndustryModal")
    );
    // The left column is always the report.
    expect(leadFlow).not.toContain('phase === "signup"');
  });

  it("keeps the report at 2:1 against the conversation", () => {
    // The report-to-chat split, independent of /signup's proportions.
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
 * The brand read classifies the industry into `brand.analysis.industry`. The
 * modal mounts behind a running analysis, so a `useState` initializer would
 * capture an empty prop and silently discard the classification.
 *
 * ⚠️ This field declares Meta's special ad categories. A wrong answer is a policy
 * violation on a real ad account, not just a worse recommendation.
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
