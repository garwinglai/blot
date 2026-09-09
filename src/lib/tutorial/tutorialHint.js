/**
 * A local note saying "this browser was last seen inside the welcome tutorial".
 *
 * ⚠️ IT IS A PAINT HINT, NEVER A SOURCE OF TRUTH, AND THAT DISTINCTION IS THE
 * WHOLE REASON IT IS ALLOWED TO EXIST. An earlier `blot:welcomeFlow` session key
 * DECIDED whether the first-run screen appeared, so a different browser meant no
 * welcome at all — that shape was deleted for good reason and must not come back.
 * This one only decides what to draw during the ~200ms before /api/tutorial
 * answers. The database stays the only thing that knows whether a tutorial is
 * running, and one fetch later it overrules whatever this said.
 *
 * ⚠️ SO EVERY FAILURE IS COSMETIC, BY CONSTRUCTION. A stale `1` shows a loading
 * card to somebody who has finished, for one fetch. A missing one on a browser
 * that never wrote it shows the old flash, once. Neither can gate a feature, lock
 * a composer, or lose progress, because nothing reads this to answer those
 * questions.
 *
 * ⚠️ NOT sessionStorage. The flash it exists to prevent happens on a cold load in
 * a new tab — a reopened laptop, a link from an email — which is exactly where a
 * session key is empty.
 */
const KEY = "blot:tutorial";

/**
 * True if this browser expects to land in a tutorial. Never throws.
 *
 * ⚠️ TWO SOURCES, BECAUSE THE FIRST LANDING HAS NO STORED NOTE YET AND IT IS THE
 * ONE THAT MATTERS MOST. The real signup path finishes onboarding at /start
 * BEFORE the account exists, then goes through /auth/callback — a server
 * redirect, which cannot write localStorage. So the very first arrival, the one
 * with the worst flash, would always miss a storage-only hint. `?welcome=1` is
 * what that redirect already carries, set on exactly the branch that claims the
 * lead — and claiming the lead is what enrols the tutorial (see claimLead.js), so
 * the parameter and the enrolment are decided by the same `if`.
 *
 * ⚠️ THE PARAMETER IS READ, NOT CONSUMED. WorkspaceContext's note says it is
 * "simply ignored" — that stays true of routing and of state. Reading it as a
 * paint hint changes nothing about what it means, and it must never become the
 * thing that decides whether a tutorial runs. That is still the database.
 *
 * ⚠️ window.location, NOT useSearchParams. This is called from a layout effect
 * that runs before paint; pulling the Next hook into the provider would drag a
 * CSR bailout into the tree for a string that is already sitting on `window`.
 */
export function readTutorialHint() {
  try {
    if (new URLSearchParams(window.location.search).get("welcome") === "1") return true;
  } catch {
    // No window, or a URL we cannot parse. Fall through to storage.
  }
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    // Private mode, blocked site data, or a browser that throws on access. The
    // honest answer is "no idea", and "no idea" must degrade to the ordinary
    // product rather than to a loading screen nothing will ever clear.
    return false;
  }
}

/** Record what the server just said. Call only with a real answer. */
export function writeTutorialHint(on) {
  try {
    if (on) localStorage.setItem(KEY, "1");
    else localStorage.removeItem(KEY);
  } catch {
    // Nothing to do and nothing to report: the next load simply pays the flash.
  }
}
