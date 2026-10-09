import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { join, relative, sep } from "path";

const root = join(process.cwd(), "src");
const read = (p) => readFileSync(join(root, p), "utf8");

/**
 * Every source file under src/ that mentions `needle`, as posix-ish paths
 * relative to src/, with comments stripped first.
 *
 * ⚠️ COMMENT-STRIPPED, BECAUSE THE COMMENTS HERE NAME THE THING THEY FORBID.
 * enrollTutorial's own doc block explains where it may be called from, and a
 * bare text match would count every one of those sentences as a caller. Same
 * reason `code()` above exists.
 *
 * ⚠️ TESTS ARE EXCLUDED. A test asserting on a caller list is not a caller, and
 * counting itself would make the assertion unfalsifiable.
 */
function grepRepo(needle, dir = root, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "__fixtures__") continue;
      grepRepo(needle, full, out);
    } else if (/\.(js|jsx)$/.test(entry.name)) {
      const src = readFileSync(full, "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/\/\/.*$/gm, "");
      if (src.includes(needle)) out.push(relative(root, full).split(sep).join("/"));
    }
  }
  return out;
}

/**
 * Source with comments stripped, for assertions about what the code DOES.
 * ⚠️ Needed because the comments here name the very things they exist to forbid
 * — "this used to append ?signup=1" is the warning, and a bare source match
 * reads it as the violation.
 */
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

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

  it("sends every account to /home, and a claimed one into its tutorial thread", () => {
    expect(callback).toContain('destination = claimedLead ? `${home}?welcome=1` : "/home"');
    expect(callback).toContain("`/home/${tutorialConversationId}`");
    // ⚠️ /onboarding is retired. A destination pointing there would be a
    // redirect into a route whose only job now is to redirect back out.
    expect(callback).not.toContain('destination = "/onboarding"');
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
   * ⚠️ THE CONVERSION IS REPORTED FROM THE SERVER, AND THE URL MARKER IS GONE.
   *
   * It used to append `?signup=1` and let a Meta Events Manager URL rule derive
   * a Lead from it. That counted one signup as FIVE, because Meta's rule engine
   * re-reads the address bar on every history change and WorkspaceContext
   * performs one on every panel open. Measured 2026-09-05: 5 leads against 2
   * landing page views and 1 real account.
   *
   * ⚠️ THE PARAMETER MUST NOT COME BACK. A query string that means "an account
   * was just created" fires a conversion for anyone who bookmarks, shares or
   * re-visits that URL. Reading it more carefully does not fix it; only the
   * server knowing the fact and reporting it itself does.
   */
  it("reports the signup from the server, never through the URL", () => {
    const callbackCode = code("app/auth/callback/route.js");
    expect(callbackCode).not.toContain("markSignup");
    expect(callbackCode).not.toContain("signup=1");
    expect(callbackCode).toContain("sendConversion(");
  });

  it("fires once per account, whatever page that account lands on", () => {
    const sendAt = callback.indexOf("sendConversion(");
    // Outside the routing decision: both destination assignments precede it, so
    // a signup arriving with a `next` is counted like any other. That case used
    // to be counted by nobody — the account was real, only our record was gone.
    expect(callback.indexOf('destination = safeRedirect(next, "/home")')).toBeLessThan(sendAt);
    expect(callback.indexOf('destination = claimedLead ? `${home}?welcome=1` : "/home"')).toBeLessThan(sendAt);
    // Gated on the idempotent credit grant, so the block runs once per account.
    expect(callback).toContain("if (isNewUser) {");
    expect(callback.indexOf("if (isNewUser) {")).toBeLessThan(sendAt);
  });

  it("does not make the person signing up wait for it", () => {
    // after() runs the POST once the redirect has already been sent. Awaiting it
    // inline would put a third-party round trip on the way into the product.
    expect(callback).toContain("after(async () => {");
    expect(callback).toContain('from "next/server"');
  });

  it("uses a stable dedup key, so a retry cannot double-count", () => {
    // ⚠️ NEVER a random id. It is what Meta collapses duplicates on, so a retry
    // — or a browser event added later for match quality — has to land on the
    // same value rather than register as a second signup.
    expect(callback).toContain("eventId: user.id");
  });

  it("finishes onboarding when it claims", () => {
    const service = read("services/onboarding/claimLead.js");
    expect(service).toContain("onboarding_completed: true");
    expect(service).toContain("onboarding_completed_at");
  });
});

describe("what the claim hands the first screen", () => {
  it("revalidates the landing-audit list after a claim", () => {
    const claimLead = read("components/features/onboarding/ClaimLead.jsx");
    // The welcome tutorial's page step opens the most recent audit, and its
    // background read decides whether to run at all from whether one exists.
    // The list was fetched before the claim wrote the row, and this key was
    // missing from the mutate list — so the analysis was in the database and
    // the screen never asked again.
    expect(claimLead).toContain("LANDING_AUDITS_KEY");
    expect(claimLead).toContain("mutate(LANDING_AUDITS_KEY)");
    expect(claimLead).toContain('mutate("brand-kit")');
  });

  /**
   * ⚠️ THIS IS THE TEST THAT KEEPS THE WELCOME TUTORIAL OFF EVERY EXISTING
   * ACCOUNT, and it is the only thing standing between a locked workspace and
   * every customer we already have.
   *
   * The tutorial locks the rail, the panels and the composer until it is
   * finished. Eligibility is not a date cutoff and not a feature flag — it is
   * the presence of a `tutorial` object in `getting_started`, written ONLY by
   * enrollInTutorial, which is called ONLY from the two writes that flip
   * `onboarding_completed` to true. Every account that exists today passed
   * through those writes long ago and will never pass through them again, so it
   * can never be enrolled.
   *
   * A third caller anywhere else breaks that guarantee silently: nothing would
   * fail, nothing would look wrong in review, and the first symptom would be a
   * paying customer unable to open their own campaigns.
   */
  it("enrols the welcome tutorial only where onboarding completes", () => {
    const claim = read("services/onboarding/claimLead.js");

    expect(claim).toContain("enrollInTutorial");
    expect(claim).toContain("onboarding_completed: true");

    // And nothing else does.
    const callers = grepRepo("enrollInTutorial");
    expect(callers.sort()).toEqual([
      "lib/tutorial/enrollTutorial.js",
      "services/onboarding/claimLead.js",
    ]);
  });

  /**
   * ⚠️ ENROLLING TWICE MUST NOT REWIND SOMEBODY'S PROGRESS. claimLead is
   * idempotent by design and has two callers of its own (/auth/callback and the
   * ClaimLead component in the platform layout), so this genuinely runs more
   * than once on the same account.
   */
  it("never overwrites a tutorial already in progress", () => {
    const enrol = read("lib/tutorial/enrollTutorial.js");
    expect(enrol).toContain("if (gs.tutorial) return gs.tutorial.conversation_id || null");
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

describe("the product pull starts at signup", () => {
  const claim = readFileSync(join(process.cwd(), "src/services/onboarding/claimLead.js"), "utf8");

  it("runs the tutorial's own pull after the redirect, only for a business with a shelf", () => {
    expect(claim).toContain("if (pullingProducts) after(() => pullSiteProducts({ supabase: createAdminClient(), user }));");
    expect(claim).toContain("!OFFER_TYPES.has(resolveBusinessType(");
    expect(claim).toContain("enrollInTutorial(admin, user.id, { pullingProducts })");
  });
});
