export function getAuthErrorMessage(error, mode = "login") {
  const isLogin = mode === "login";
  const action = isLogin ? "log in" : "sign up";

  // Handle specific Supabase auth errors using error codes
  const errorMessages = {
    invalid_credentials: "Invalid email or password. Please check your credentials.",
    email_not_confirmed: `Please verify your email address before ${isLogin ? "logging" : "signing"} in. Check your inbox for the confirmation link.`,
    user_not_found: "Account not found. Please check your email or sign up.",
    over_request_rate_limit: `Too many ${action} attempts. Please wait a few minutes and try again.`,
    over_email_send_rate_limit: "Too many requests for this email. Please wait a few minutes and try again.",
    email_provider_disabled: `Email ${action} is currently disabled. Please contact support.`,
    signup_disabled: "Account creation is currently disabled. Please contact support.",
    email_address_invalid: "Please enter a valid email address.",
    email_address_not_authorized: "Email sending is not allowed for this address. Please contact support.",
    weak_password: "Password does not meet security requirements.",
    user_banned: "Your account has been temporarily suspended. Please contact support.",
    session_expired: "Your session has expired. Please log in again.",
    unexpected_failure: "An unexpected error occurred. Please try again later.",
    validation_failed: "Please check your email and password format.",
    email_exists: "An account with this email already exists. Please log in instead.",
    user_already_exists: "An account with this email already exists. Please log in instead.",
  };

  if (error.code && errorMessages[error.code]) {
    return errorMessages[error.code];
  }

  // Fallback to message-based handling
  if (error.message) {
    if (error.message.includes("Invalid login credentials")) {
      return "Email not found.";
    }
    if (error.message.includes("Email not confirmed")) {
      return `Please verify your email address before ${isLogin ? "logging" : "signing"} in. Check your inbox for the confirmation link.`;
    }
    if (error.message.includes("Too many requests")) {
      return `Too many ${action} attempts. Please wait a few minutes and try again.`;
    }
    if (error.message.includes("already registered") || error.message.includes("already exists")) {
      return "An account with this email already exists. Please log in instead.";
    }
    if (error.message.includes("Password should be at least")) {
      return "Password must be at least 8 characters long.";
    }
    if (error.message.includes("Unable to validate email")) {
      return "Please enter a valid email address.";
    }
    return error.message;
  }

  return `An error occurred during ${action}. Please try again.`;
}
