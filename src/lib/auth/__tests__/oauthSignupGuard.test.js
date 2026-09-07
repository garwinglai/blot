import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "fs";
import { join, relative } from "path";

const root = join(process.cwd(), "src");
const read = (p) => readFileSync(join(root, p), "utf8");

/** Every .js/.jsx under src, for the sweep below. */
function* sourceFiles(dir = root) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) yield* sourceFiles(full);
    else if (/\.jsx?$/.test(entry.name)) yield full;
  }
}

/**
 * Source with comments stripped, for assertions about what the code DOES.
 * ⚠️ Needed because the comments in these files name the very things they exist
 * to forbid — "a global signOut would revoke every refresh token" is the
 * warning, and a bare source match reads it as the violation.
 */
const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");

/**
 * "Continue with Google" means what the button it sits on says.
 *
 * ⚠️ SOURCE-TEXT ASSERTIONS, LIKE claimLanding.test.js AND FOR THE SAME REASON.
 * Every failure covered here is an ORDERING or WIRING mistake with no wrong
 * output to assert on: OAuth returned a perfectly good session, the callback
 * granted nothing twice, and the only symptom was a customer landing in their
 * own workspace with a stranger's brand kit written over it. Seeing it
 * behaviourally would need a live Supabase and a real Google round trip; this
 * repo runs vitest in `node` with no React testing library, on purpose.
 */
describe("a Google sign-up cannot silently be a log-in", () => {
  const callback = read("app/auth/callback/route.js");
  const callbackCode = code("app/auth/callback/route.js");

  /**
   * ⚠️ A SWEEP, NOT A LIST, BECAUSE THE NEXT BUTTON IS THE ONE THAT WILL BE
   * WRONG. Every hole in this class was written by somebody copying a working
   * Google button that happened to be the unguarded one, and no assertion about
   * the three call sites that exist today would have caught any of them.
   *
   * An unguarded call is not a syntax error and not a visible bug: OAuth returns
   * a perfectly good session either way. It just quietly means "whatever Google
   * decides, with nobody checking".
   */
  it("has no Google button anywhere that forgets to name its mode", () => {
    /**
     * ⚠️ EMPTY, AND IT SHOULD STAY EMPTY. /signup was the last exception: it had
     * nowhere to SHOW a refusal, so the flag would have bounced people back to a
     * silent page. It has the notice and the log-in modal now, and its server
     * component lets `error=account_exists` past the lead gate that would
     * otherwise redirect the bounce away. Adding a name here is a decision to
     * ship a button that does not mean what it says.
     */
    const KNOWN_UNGUARDED = [];

    const unguarded = [];
    for (const file of sourceFiles()) {
      const rel = relative(root, file);
      if (rel.startsWith("hooks/auth/useGoogleAuth")) continue; // the hook itself
      if (rel.includes("__tests__")) continue; // including this file, which names it
      for (const line of read(rel).split("\n")) {
        if (!line.includes("signInWithGoogle(")) continue;
        // The declaration and the destructure out of the hook, not a call.
        if (/const .*signInWithGoogle|signInWithGoogle = /.test(line)) continue;
        if (!line.includes("mode:")) unguarded.push(rel);
      }
    }

    expect([...new Set(unguarded)].sort()).toEqual(KNOWN_UNGUARDED);
  });

  it("sends the button's promise to the server, since Google has no such switch", () => {
    const hook = code("hooks/auth/useGoogleAuth.js");
    // Both directions ride the same parameter. "login" alone was the old state,
    // and it is what left the sign-up half unguarded.
    expect(hook).toContain('options.mode === "signup"');
    expect(hook).toContain('callbackUrl.searchParams.set("mode", options.mode)');

    const choice = code("components/features/onboarding/LeadFlow/SignupDrawer/SignupChoice.jsx");
    expect(choice).toContain('mode: "signup"');
    // `from` is where a refusal returns to. Without it the reader is dropped on
    // the landing page, losing the onboarding they were on the last step of.
    expect(choice).toContain("from: pathname");
  });

  /**
   * ⚠️ THE ORDER IS THE WHOLE GUARD. Below the claim, refusing would mean
   * unpicking a brand kit, an industry and a survey already written over an
   * existing account's own. That overwrite is the damage this prevents, not the
   * wrong session.
   */
  it("refuses above the credit grant and above the lead claim", () => {
    const guard = callback.indexOf("rejectExistingOAuthSignup({");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(callback.indexOf("grantSignupCredits("));
    expect(guard).toBeLessThan(callback.indexOf("claimLeadForUser("));
  });

  it("sends the reader back where they were, with the address and the drawer", () => {
    expect(callbackCode).toContain('error: "account_exists"');
    // step=signup reopens the drawer they left rather than dropping them at the
    // top of a finished analysis; the address is what lets /start name it.
    expect(callbackCode).toContain('params: { step: "signup", email: user.email || "" }');
    expect(callbackCode).toContain('from: searchParams.get("from")');
  });

  /**
   * ⚠️ THE ASYMMETRY AGAINST rejectNewOAuthLogin IS DELIBERATE AND MUST SURVIVE.
   * That guard DELETES, because the account it touches is seconds old and nobody
   * wanted it. This one is standing in front of a real customer's account, and a
   * copy-paste of the delete would be the worst bug in the repo.
   */
  it("never deletes the account it refuses", () => {
    const guard = code("lib/auth/rejectExistingOAuthSignup.js");
    expect(guard).not.toContain("deleteUser");
    expect(guard).not.toContain("admin.auth.admin");
  });

  /**
   * ⚠️ supabase-js DEFAULTS signOut TO GLOBAL, which revokes every refresh token
   * the account holds. On this path that means a mis-click in the sign-up drawer
   * signs the person out of Blot on their phone, their laptop and every other
   * tab. Only the session this request just minted should die.
   */
  it("drops only the session it just minted, not every device they own", () => {
    const guard = code("lib/auth/rejectExistingOAuthSignup.js");
    expect(guard).toContain('signOut({ scope: "local" })');
  });

  /**
   * ⚠️ THE TWO MISTAKES ARE NOT SYMMETRICAL. Refusing a genuinely new signup
   * tells a stranger they already have an account they cannot log into, which
   * ends the funnel. Letting an existing one through is only yesterday's
   * behaviour, and the claim guard is behind it. So every uncertain answer —
   * an unparseable timestamp, a failed lookup, no credits row — reads as "new".
   */
  it("treats every uncertain answer as a new account", () => {
    const guard = code("lib/auth/rejectExistingOAuthSignup.js");
    expect(guard).toContain("if (!Number.isFinite(createdAt)) return false;");
    expect(guard).toContain("if (error) return false;");
    // Both gates, and both must agree before anyone is turned away.
    expect(guard).toContain("Date.now() - createdAt <= FRESH_WINDOW_MS");
    expect(guard).toContain('.from("user_credits")');
  });
});

/**
 * The safe behind the door.
 *
 * ⚠️ IT LIVES WITH THE OAUTH GUARD BECAUSE IT IS THE SECOND HALF OF ONE FIX, and
 * separating them is how the reasoning gets lost. The guard above stops the known
 * way in; this assumes that guard will one day be bypassed by a path nobody
 * anticipated and makes the worst case "nothing happened".
 */
describe("a claim fills an empty account and never overwrites a full one", () => {
  const claim = code("services/onboarding/claimLead.js");

  it("refuses an account that already has a business", () => {
    expect(claim).toContain("accountHasBusiness(user.id)");
    expect(claim).toContain('reason: "account_not_empty"');
    // `source_url`, not the row's existence: persistBrandKit and Shopify
    // hydration both create empty business_profiles rows for accounts that have
    // never had a website read.
    expect(claim).toContain('.not("source_url", "is", null)');
  });

  /**
   * ⚠️ ABOVE markClaimed IS THE ONLY PLACE THIS WORKS. Stamping first burns the
   * lead on the account that was refused, and markClaimed fires WHERE claimed_by
   * IS NULL — so the account they go on to create correctly would find the row
   * taken and inherit nothing.
   */
  it("refuses before it stamps, so the lead survives for the right account", () => {
    const guard = claim.indexOf("accountHasBusiness(user.id)");
    expect(guard).toBeGreaterThan(-1);
    expect(guard).toBeLessThan(claim.indexOf("markClaimed(token, user.id)"));
  });

  /**
   * ⚠️ THE COOKIE IS THE ONLY WAY BACK TO AN UNCLAIMED LEAD. Both callers clear
   * it once the row has an owner, and the claim route fires from the platform
   * layout for every signed-in user — so an established customer who walks
   * through /start in a browser they are already signed into trips it on their
   * next page load. Clearing there would lose that onboarding for good.
   */
  it("keeps the lead cookie when the claim was refused, in both callers", () => {
    const route = code("app/api/onboarding/claim/route.js");
    expect(route).toContain('if (result?.reason === "account_not_empty") return response;');

    const callback = code("app/auth/callback/route.js");
    expect(callback).toContain('refusedLead = result?.reason === "account_not_empty"');
    expect(callback).toContain("if (leadToken && !refusedLead) clearLeadCookie(response);");
  });

  /**
   * ⚠️ A FAILED LOOKUP MUST NOT REFUSE. It would cost a brand new account the
   * onboarding it just finished, and the account it would be protecting is one
   * the OAuth guard has already turned away at the door.
   */
  it("treats a failed lookup as an empty account", () => {
    expect(claim).toContain('console.error("[claim] business lookup failed:');
    expect(claim).toMatch(/business lookup failed[\s\S]{0,80}return false;/);
  });
});

describe("the two dead ends answer where they were asked", () => {
  const leadFlow = read("components/features/onboarding/LeadFlow/LeadFlow.jsx");

  /**
   * ⚠️ THE READER MAY HAVE MEANT IT. Every other auth error on this page belongs
   * to someone who was trying to log in, so opening the log-in form finishes
   * their sentence. `account_exists` belongs to someone who was trying to SIGN
   * UP and may have wanted a second account, so it shows the alert and lets them
   * choose. Auto-opening the modal would decide for them.
   */
  it("shows the refusal rather than opening a log-in form over it", () => {
    expect(leadFlow).toContain('const refusedSignup = authError === "account_exists"');
    expect(leadFlow).toContain("useState(Boolean(authError) && !refusedSignup)");
    expect(leadFlow).toContain("existingAccount={signupRefusal}");
  });

  /**
   * ⚠️ BOTH DOORS USED TO LEAVE THE PAGE. "Log in instead" pointed at `/?login=1`
   * — the landing page — so the one reader who has proved they are already a
   * customer was navigated out of the analysis they had spent twenty minutes on.
   */
  it("opens the log-in modal in place, prefilled, rather than linking away", () => {
    const form = code(
      "components/features/onboarding/LeadFlow/SignupDrawer/EmailSignupForm.jsx",
    );
    expect(form).not.toContain("login=1");
    expect(form).toContain("onLogin(email)");

    // ⚠️ IN features/auth, NOT IN EITHER FORM'S FOLDER. Both signup surfaces hit
    // the same refusal, and a copy per surface is how the identical dead end
    // ends up with two different sentences.
    const notice = code("components/features/auth/ExistingAccountNotice.jsx");
    expect(notice).toContain("onLogin(email)");

    // The modal has to be reachable from the working screen at all, which is
    // where both of those dead ends happen.
    expect(leadFlow).toContain("initialEmail={loginEmail}");
    expect(leadFlow.indexOf("<LoginModal")).toBeLessThan(leadFlow.indexOf("<ConfirmIndustryModal"));
  });

  /**
   * ⚠️ /signup IS THE SECOND SIGNUP SURFACE AND IT GETS THE SAME TWO DOORS. It
   * is reachable only through LeadFlow's `?fallback=1` outage path, which is
   * exactly why it was the one left unguarded — and exactly why a reader who
   * hits it is already having the worst version of this flow.
   */
  it("gives /signup the same doors, and a front door the refusal can get back through", () => {
    const form = code("components/features/signup/SignupPage/SignupForm.jsx");
    expect(form).toContain('mode: "signup"');
    expect(form).toContain("from: pathname");
    expect(form).toContain("<ExistingAccountNotice");
    // Log-in opens here rather than sending the reader to the landing page
    // carrying an instruction to open it there.
    expect(form).toContain("<LoginModal");
    expect(form).not.toContain("login=1");

    /**
     * ⚠️ THE PAGE'S OWN GATE WOULD OTHERWISE EAT THE BOUNCE. app/signup redirects
     * anyone without an unclaimed lead cookie to /start, and someone who reached
     * /signup through `fallback=1` has no lead — so the refusal would land on
     * the redirect and the message would never reach anybody.
     */
    const page = code("app/signup/page.jsx");
    expect(page).toContain('typeof params?.error === "string"');
    expect(page).toContain("&& !bouncedBack");
  });

  /**
   * ⚠️ ON OPEN, NOT ON MOUNT. The modal is mounted permanently and opened by a
   * flag, so a `useState` initializer would read the address while the reader
   * was still typing their password — long before anyone knew it was taken — and
   * the prefill would silently never happen. Same failure the industry gate had.
   */
  it("reads the prefilled address when the modal opens", () => {
    const modal = code("components/features/auth/LoginModal/LoginModal.jsx");
    expect(modal).toContain("if (isOpen && initialEmail) setEmail(initialEmail);");
    expect(modal).toContain("}, [isOpen, initialEmail]);");
  });

  /**
   * ⚠️ THE ADDRESS COMES OFF THE URL ONCE IT HAS BEEN READ. It has to arrive
   * that way — Google's account chooser is the only thing that knew which
   * account was picked — but there is no reason for someone's email to survive
   * in their history or in a link they paste to a colleague.
   */
  it("strips the address from the URL and keeps the step", () => {
    expect(leadFlow).toContain('url.searchParams.delete("email")');
    expect(leadFlow).toContain('url.searchParams.delete("error")');
    expect(leadFlow).not.toContain('url.searchParams.delete("step");\n    window.history.replaceState(null');
  });

  /**
   * ⚠️ GoTrue REPORTS A TAKEN ADDRESS TWO WAYS depending on whether email
   * confirmation is on, and that setting lives in the Supabase dashboard rather
   * than in this repo. Binding the way out to one code means a toggle nobody
   * deployed silently removes it.
   */
  it("recognises both of GoTrue's names for an address that is taken", () => {
    const errors = read("lib/utils/authErrors.js");
    expect(errors).toContain("user_already_exists:");
    expect(errors).toContain("account_exists:");
    const form = code(
      "components/features/onboarding/LeadFlow/SignupDrawer/EmailSignupForm.jsx",
    );
    expect(form).toContain('error.code === "email_exists" || error.code === "user_already_exists"');
  });
});
