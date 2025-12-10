const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(email) {
  if (!email) return "Email is required";
  if (!EMAIL_REGEX.test(email)) return "Please enter a valid email";
  return null;
}

export function validatePassword(password, isSignup = false) {
  if (!password) return "Password is required";
  if (isSignup) {
    if (password.length < 8) return "Password must be at least 8 characters";
    if (!/[a-zA-Z]/.test(password)) return "Password must contain a letter";
    if (!/\d/.test(password)) return "Password must contain a number";
  }
  return null;
}

export function validatePasswordMatch(password, confirmPassword) {
  if (password !== confirmPassword) return "Passwords do not match";
  return null;
}
