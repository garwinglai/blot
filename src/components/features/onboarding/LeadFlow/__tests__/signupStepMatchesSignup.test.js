import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { SIGNUP } from "@/content/signup";

const read = (p) => readFileSync(join(process.cwd(), "src", p), "utf8");

/**
 * Source with comments stripped, for the assertions that are about what the code
 * DOES. ⚠️ Needed because the comments in these files name the very things they
 * exist to forbid — "a local `supabase.auth.signUp` would look identical" is the
 * warning, and a bare source match reads it as the violation.
 */
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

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
   * ⚠️ THE SIGNUP STEP IS A DRAWER IN THE CHAT COLUMN NOW. Three shapes, in
   * order: a column swap (visually indistinguishable from leaving, so the
   * analysis they were signing up FOR left the screen), then a centered modal
   * over the whole workspace (kept the report on screen but dimmed it and
   * stopped both columns to ask one question), and now a drawer that rises
   * inside the chat column. The report never dims, and the form arrives in the
   * same place the visitor's last three answers did.
   *
   * ⚠️ THE "ONE FORM, TWO FRAMES" RULE MOVED DOWN A LAYER, IT WAS NOT DROPPED.
   * The drawer asks the choice BEFORE it asks for anything typed, which is a
   * different interaction from SignupForm's four-controls-at-once, so a third
   * `variant` would have been a second form wearing the first one's name. What
   * must not fork is the WIRING and the PROMISE: auth goes through the shared
   * hooks, copy comes out of content/signup.js. Those are what "two places to
   * fix a bug and two promises above the same button" actually meant.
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
    // The fields live behind the reveal. Rendering EmailSignupForm
    // unconditionally would put us back on the four-control form.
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
