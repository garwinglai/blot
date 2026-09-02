import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const root = join(process.cwd(), "src");
const read = (p) => readFileSync(join(root, p), "utf8");

/**
 * Where a finished onboarding lands, guarded structurally.
 *
 * ⚠️ THESE ARE SOURCE-TEXT ASSERTIONS, WHICH IS UNUSUAL AND DELIBERATE. Both
 * bugs they cover were ORDERING and WIRING mistakes with no wrong output to
 * assert on: every function returned exactly what it promised, the results just
 * arrived after the decision that needed them, or never reached the screen that
 * read them. A behavioural test would need a live Supabase, a real OAuth round
 * trip and a mounted React tree to see either one — and this repo runs vitest in
 * a node environment with no React testing library, on purpose.
 *
 * Both failures were also SILENT in exactly the same way: a working app that
 * quietly showed someone less than it had. That is the kind of regression worth
 * spending a structural test on.
 */
describe("a claimed lead does not get asked to onboard again", () => {
  const callback = read("app/auth/callback/route.js");

  /**
   * ⚠️ THE ORIGINAL BUG IS NOW STRUCTURALLY IMPOSSIBLE, WHICH IS WHY THIS
   * ASSERTION INVERTED. The claim sets `onboarding_completed`, and routing on a
   * value the same request had just written was the race — a read that landed
   * first sent a fully-onboarded account to /onboarding. There is no second
   * onboarding to send anyone to now, so the callback does not read the flag at
   * all, and the ordering it used to depend on cannot be got wrong again.
   */
  it("does not route on onboarding_completed at all any more", () => {
    expect(callback).toContain("claimLeadForUser(");
    expect(callback).not.toContain('.select("onboarding_completed")');
  });

  it("sends every account to /home, and a claimed one to the welcome screen", () => {
    expect(callback).toContain('destination = claimedLead ? "/home?welcome=1" : "/home"');
    // ⚠️ /onboarding is retired. A destination pointing there would be a
    // redirect into a route whose only job now is to redirect back out.
    expect(callback).not.toContain('destination = "/onboarding"');
    expect(callback).not.toContain('"/onboarding?signup=1"');
  });

  /**
   * ⚠️ AN ACCOUNT THAT NEVER HAD A LEAD IS STILL FINISHED. The `?fallback=1`
   * outage path at /signup is the only way in without one, and leaving the flag
   * false would strand that account outside the credit gate and the Getting
   * Started checklist with no flow left that could ever flip it.
   */
  it("marks a lead-less new account complete, since nothing is left to ask it", () => {
    expect(callback).toContain("if (isNewUser && !claimedLead)");
    expect(callback).toContain("onboarding_completed: true");
  });

  /**
   * ⚠️ THE MARKER IS APPLIED TO EVERY DESTINATION, NOT TO A LIST OF THEM. It
   * used to be two special cases inside the `else`, which meant a signup that
   * arrived carrying a `next` was counted by nobody — the account was real and
   * only our record of it was missing. Marking once, outside the routing
   * decision, is what makes "URL contains signup=1" a complete rule.
   */
  it("marks the one-time signup conversion whatever page that account lands on", () => {
    const markAt = callback.indexOf("destination = markSignup(destination)");
    expect(markAt).toBeGreaterThan(-1);
    // Outside the branch: the `next` early-return assigns above it, and the
    // onboarding/welcome branch closes before it.
    expect(callback.indexOf('destination = safeRedirect(next, "/home")')).toBeLessThan(markAt);
    expect(callback.indexOf('if (claimedLead) destination = "/home?welcome=1"')).toBeLessThan(markAt);
    // Gated on the idempotent credit grant, so it fires once per account.
    expect(callback).toContain("if (isNewUser) {");
  });

  it("finishes onboarding when it claims", () => {
    const service = read("services/onboarding/claimLead.js");
    expect(service).toContain("onboarding_completed: true");
    expect(service).toContain("onboarding_completed_at");
  });
});

describe("the welcome screen can see both halves of the analysis", () => {
  it("revalidates the landing-audit list after a claim", () => {
    const claimLead = read("components/features/onboarding/ClaimLead.jsx");
    // WelcomeReview decides whether to offer "Review your landing page analysis"
    // from this list. It was fetched before the claim wrote the row, and this
    // key was missing from the mutate list — so the brand kit card appeared and
    // the page analysis card silently did not.
    expect(claimLead).toContain("LANDING_AUDITS_KEY");
    expect(claimLead).toContain("mutate(LANDING_AUDITS_KEY)");
    expect(claimLead).toContain('mutate("brand-kit")');
  });

  it("offers a card for each half, and only when that half exists", () => {
    const review = read("components/features/home/WelcomeOverlay/WelcomeReview.jsx");
    // Titles, not sentences: the cards were reworked to one title and one line
    // each. What matters to this test is that both halves are offered.
    expect(review).toContain("Your landing page");
    expect(review).toContain("Your brand kit");
    // Still gated, so a failed page read shows a brand card rather than a dead
    // one — but `assumeBoth` lets the claim path render before the fetch lands.
    // See the skeleton test below for why that exception exists.
    expect(review).toContain("{(audit || assumeBoth) && (");
    expect(review).toContain("{(hasBrand || assumeBoth) && (");
  });

  /**
   * ⚠️ THE CLAIM PATH MUST NOT MAKE ANYONE WATCH TWO BUTTONS LOAD. The review
   * cards carry static labels; the only thing SWR is fetching is whether to show
   * them at all, plus the fix count. `?welcome=1` is sent only after a
   * successful claim, and a claim means both halves were written — so on that
   * path the answer is already known and the skeleton is pure waiting.
   */
  it("skips the skeleton when the URL already proves there is a review", () => {
    const overlay = read("components/features/home/WelcomeOverlay/WelcomeOverlay.jsx");
    expect(overlay).toContain("!welcomeFromClaim && Boolean(auditsLoading");
    expect(overlay).toContain("welcomeFromClaim || Boolean(latestAudit");
    expect(overlay).toContain("assumeBoth=");
  });

  it("never prints a made-up fix count while the real one is loading", () => {
    const review = read("components/features/home/WelcomeOverlay/WelcomeReview.jsx");
    // The chip appears a beat later rather than showing a placeholder number on
    // the first screen of somebody's account.
    expect(review).toContain("!audit\n                ? null");
  });

  it("raises the welcome from the URL, since a redirect cannot write sessionStorage", () => {
    const ctx = read("contexts/WorkspaceContext.jsx");
    expect(ctx).toContain('searchParams.get("welcome")');
    expect(ctx).toContain('sessionStorage.getItem("blot:welcomeFlow")');
    // ⚠️ `signup` must survive the strip — the conversion rule fires on the load
    // that carries it.
    expect(ctx).toContain('url.searchParams.delete("welcome")');
    expect(ctx).not.toContain('searchParams.delete("signup")');
  });
});

/**
 * ⚠️ THE COMPETITOR RESEARCH USED TO BE COMPUTED AND THEN DROPPED, and it is the
 * same class of failure the rest of this file guards: a working app that quietly
 * showed someone less than it had. The brand read, the logo and the page audit
 * all crossed over at claim; the deepest of the four did not, so the signed-in
 * product was weaker than the demo that sold it. Nothing errored, nothing
 * looked broken, and the only symptom was an empty panel.
 */
describe("the signup analysis survives the claim", () => {
  const claim = read("services/onboarding/claimLead.js");

  it("writes the lead's competitors into the research table", () => {
    expect(claim).toContain("storeResearchRun");
    expect(claim).toContain("claimCompetitors(");
    expect(claim).toContain('source: "onboarding"');
  });

  it("passes the SERVER row, so the walled patterns arrive unlocked", () => {
    // toPublicCompetitors strips `winners` for a browser. Claiming through that
    // redaction would hand the new account an empty recommendations list — the
    // one thing signing up was supposed to buy.
    //
    // ⚠️ THE CALL, NOT THE WORD. The claim's own comment explains why it reads
    // the server row, so a bare substring check fails on the documentation that
    // exists to prevent the bug.
    expect(claim).toContain("lead?.competitors");
    expect(claim).not.toContain("toPublicCompetitors(");
    expect(claim).not.toContain("import { toPublicCompetitors");
  });

  it("cannot cost anyone their account when it fails", () => {
    // Same shape as every other transfer here: its own try/catch, non-fatal.
    // A dead Ad Library thumbnail must never fail a signup.
    expect(claim).toContain('console.error("[claim] competitors failed:');
  });

  it("is read back by the panel that shows it", () => {
    const tab = read("components/features/platform/panels/ResearchPanel/BlotResearchTab.jsx");
    expect(tab).toContain("useResearchRuns");
    expect(tab).toContain("CompetitorReport");
    // The source line is what stops a brand-new account reading its own signup
    // research as something that appeared from nowhere.
    expect(tab).toContain('run.source === "onboarding"');
  });
});
