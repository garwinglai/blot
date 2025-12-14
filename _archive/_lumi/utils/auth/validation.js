export function validateEmail(email) {
  if (!email) {
    return "Please enter your email";
  }
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!emailRegex.test(email)) {
    return "Please enter a valid email address";
  }
  return null;
}

export function validatePassword(password, isSignup = false) {
  if (!password) {
    return "Please enter your password";
  }

  if (isSignup) {
    if (password.length < 8) {
      return "Password must be at least 8 characters long";
    }
    const hasNumber = /\d/.test(password);
    const hasLetter = /[a-zA-Z]/.test(password);
    if (!hasNumber || !hasLetter) {
      return "Password must contain both letters and numbers";
    }
  }

  return null;
}

export function validatePasswordMatch(password, confirmPassword) {
  if (!confirmPassword) {
    return "Please confirm your password";
  }
  if (password !== confirmPassword) {
    return "Passwords do not match";
  }
  return null;
}

export function validateLoginForm(email, password) {
  const emailError = validateEmail(email);
  if (emailError) return emailError;

  const passwordError = validatePassword(password);
  if (passwordError) return passwordError;

  return null;
}

export function validateSignupForm(email, password, confirmPassword) {
  const emailError = validateEmail(email);
  if (emailError) return emailError;

  const passwordError = validatePassword(password, true);
  if (passwordError) return passwordError;

  const matchError = validatePasswordMatch(password, confirmPassword);
  if (matchError) return matchError;

  return null;
}
