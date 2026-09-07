const ERROR_MESSAGES = {
  invalid_credentials: "Invalid email or password",
  /**
   * ⚠️ REACHED FROM BOTH SIDES OF THE LOG-IN MODAL. The password form sets it
   * after /api/account/check-email comes back empty, and /auth/callback
   * redirects with it after refusing a Google log-in for an address that has no
   * account. The wording avoids "this email" for that reason — the Google path
   * never had one typed into it.
   *
   * The "Sign up to create one" half is a link, so it lives in AuthErrorHint
   * rather than in this string.
   */
  email_not_found: "No account found with that email.",
  wrong_password: "Incorrect password. Try again.",
  oauth_user: "This account uses Google sign-in",
  email_not_confirmed: "Please check your email to confirm your account",
  user_not_found: "No account found with this email",
  email_exists: "An account with this email already exists",
  /**
   * ⚠️ THE SAME FACT, FROM A DIFFERENT MESSENGER, AND THE ALIAS IS NOT COSMETIC.
   * GoTrue reports an existing address one of two ways depending on a setting in
   * the Supabase DASHBOARD: with email confirmation ON it returns a success with
   * an empty `identities` array (useEmailAuth turns that into `email_exists`),
   * and with it OFF it returns this code instead. Without this line, switching
   * that toggle would silently downgrade a clear "you already have an account,
   * log in" into the generic "Unable to create account. Please try again." AND
   * take the log-in link with it, because the link is bound to the code.
   */
  user_already_exists: "An account with this email already exists",
  /**
   * The Google half of the same dead end. /auth/callback sends it back when
   * "Continue with Google" on a SIGN-UP surface turns out to be an address that
   * already has an account — see lib/auth/rejectExistingOAuthSignup.js.
   *
   * ⚠️ IT SAYS "THAT EMAIL", NOT "THIS EMAIL". Nothing was typed on the Google
   * path, so there is no field on screen for "this" to point at.
   */
  account_exists: "An account already exists with that email.",
  over_request_rate_limit: "Too many attempts. Please wait a moment",
  // ⚠️ THE FALLBACK ONLY. weakPasswordMessage() below answers this code in
  // practice, because "too weak" names no requirement and leaves the reader
  // retyping variations of a password that will never be accepted.
  weak_password: "Password is too weak",
  signup_disabled: "Sign up is currently disabled",
  otp_expired: "Your verification link has expired. Please request a new one below.",
  session_expired: "You were signed out. Sign in to pick up where you left off.",
  // Distinct from session_expired on purpose: the session may be perfectly
  // valid and we simply could not reach the service to check it.
  auth_unreachable: "We couldn't reach the sign-in service. Check your connection and try again.",
  auth_failed: "That sign-in link didn't work. Sign in again below.",
};

/**
 * The reason codes middleware and the auth callback put on "/?error=", mapped
 * to what the sign-in modal should say. Anything not listed here is ignored
 * rather than shown raw, so a stray query param can't put text on the page.
 */
export function getRedirectErrorMessage(code) {
  return ERROR_MESSAGES[code] || null;
}

/**
 * Blot's live password policy, verified against the running Supabase project on
 * 2026-09-06 by submitting deliberately-failing passwords and reading back what
 * GoTrue objected to. THREE rules, and the third is the surprising one:
 *
 *   1. at least 8 characters
 *   2. at least one letter and at least one digit
 *      (⚠️ ONE COMBINED LETTER SET — "a" satisfies it as well as "A" does. It is
 *      NOT "one uppercase AND one lowercase", which is what the wording of
 *      GoTrue's message looks like at a glance.)
 *   3. not a password known from a public breach (leaked-password protection is
 *      ON for this project)
 *
 * ⚠️ RULE 3 IS WHY A GENERIC MESSAGE WAS EXPENSIVE. A reader whose password is
 * long, mixed and perfectly "strong" still gets refused, and "Password is too
 * weak" tells them to do the one thing that cannot help: add more characters.
 * It is also the only rule that cannot be printed as a requirement in advance,
 * so it HAS to be said at the moment it fires.
 *
 * ⚠️ THE RULES LIVE IN THE SUPABASE DASHBOARD, NOT IN THIS REPO, so they can be
 * changed without a deploy. That is why this reads what the server actually
 * said instead of asserting the policy from here — a stricter setting starts
 * being explained correctly on its own.
 */
export const PASSWORD_RULE_HINT = "At least 8 characters, with a letter and a number.";

/**
 * ⚠️ WRITTEN AS THREE WHOLE SENTENCES, NOT ASSEMBLED FROM A LIST. The obvious
 * version joins the failed rules with "and" and produces "Use at least 8
 * characters and a letter and a number", because the character rule is itself
 * already a conjunction. There are only three combinations; spelling them out
 * costs less than a joiner that has to know that.
 */
function fixableSentence(needLength, needChars) {
  if (needLength && needChars) return "Use at least 8 characters, including a letter and a number.";
  if (needLength) return "Use at least 8 characters.";
  if (needChars) return "Add a letter and a number.";
  return "";
}

/**
 * Turn a weak-password refusal into the specific thing to change.
 *
 * Reads `reasons` when supabase-js supplies it and falls back to matching
 * GoTrue's own sentences, because the two do not always both arrive: the REST
 * body carries the prose, the JS client carries the array, and which one is
 * populated depends on the client version.
 */
export function weakPasswordMessage(error) {
  const reasons = Array.isArray(error?.reasons) ? error.reasons : [];
  const raw = (error?.message || "").toLowerCase();
  const hit = (reason, sentence) => reasons.includes(reason) || raw.includes(sentence);

  const fixable = fixableSentence(
    hit("length", "at least 8 characters"),
    hit("characters", "at least one character of each")
  );

  // Breach reuse is a different act from "make it stronger", so it stays its own
  // sentence. Adding a digit to a leaked password leaves it leaked.
  if (hit("pwned", "known to be weak")) {
    const lead = fixable ? `${fixable} ` : "";
    return `${lead}This password has appeared in a public data breach, so pick one you have not used on another site.`;
  }

  return fixable || ERROR_MESSAGES.weak_password;
}

export function getAuthErrorMessage(error, mode = "signin") {
  let code = error.code;

  // ⚠️ BEFORE THE MAP LOOKUP. `weak_password` has an entry in ERROR_MESSAGES as
  // a fallback, and the map is consulted first, so answering here is the only
  // way the specific message ever gets out.
  if (code === "weak_password" || (error.message || "").includes("Password should be")) {
    return { message: weakPasswordMessage(error), code: "weak_password" };
  }

  // Check error code first
  if (code && ERROR_MESSAGES[code]) {
    return { message: ERROR_MESSAGES[code], code };
  }

  // Fallback to message matching
  const msg = error.message?.toLowerCase() || "";
  if (msg.includes("invalid login")) code = "invalid_credentials";
  else if (msg.includes("email not confirmed")) code = "email_not_confirmed";
  else if (msg.includes("rate limit")) code = "over_request_rate_limit";

  if (code && ERROR_MESSAGES[code]) {
    return { message: ERROR_MESSAGES[code], code };
  }

  // Generic fallback
  const fallbacks = {
    signin: "Unable to sign in. Please try again.",
    signup: "Unable to create account. Please try again.",
    resend: "Unable to send verification email. Please try again.",
  };
  return { message: fallbacks[mode] || fallbacks.signin, code: null };
}
