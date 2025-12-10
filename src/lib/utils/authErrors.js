const ERROR_MESSAGES = {
  invalid_credentials: "Invalid email or password",
  email_not_confirmed: "Please check your email to confirm your account",
  user_not_found: "No account found with this email",
  email_exists: "An account with this email already exists",
  over_request_rate_limit: "Too many attempts. Please wait a moment",
  weak_password: "Password is too weak",
  signup_disabled: "Sign up is currently disabled",
};

export function getAuthErrorMessage(error, mode = "signin") {
  // Check error code first
  if (error.code && ERROR_MESSAGES[error.code]) {
    return ERROR_MESSAGES[error.code];
  }

  // Fallback to message matching
  const msg = error.message?.toLowerCase() || "";
  if (msg.includes("invalid login")) return ERROR_MESSAGES.invalid_credentials;
  if (msg.includes("email not confirmed"))
    return ERROR_MESSAGES.email_not_confirmed;
  if (msg.includes("rate limit")) return ERROR_MESSAGES.over_request_rate_limit;

  // Generic fallback
  return mode === "signin"
    ? "Unable to sign in. Please try again."
    : "Unable to create account. Please try again.";
}
