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
  over_request_rate_limit: "Too many attempts. Please wait a moment",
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

export function getAuthErrorMessage(error, mode = "signin") {
  let code = error.code;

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
