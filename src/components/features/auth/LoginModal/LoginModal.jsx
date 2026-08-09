"use client";

import { useState, useEffect } from "react";
import { GoogleIcon, AnimatedBorder, Modal, ErrorMessage, Input } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";
import { getRedirectErrorMessage } from "@/lib/utils/authErrors";

export default function LoginModal({ isOpen, onClose, authError, next, defaultSignUp = false }) {
  const {
    signInWithGoogle,
    loading: googleLoading,
    error: googleError,
  } = useGoogleAuth();

  const {
    signIn,
    signUp,
    resend,
    loading: emailLoading,
    error: emailError,
    clearError: clearEmailError,
  } = useEmailAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSignUp, setIsSignUp] = useState(defaultSignUp);
  const [signUpSuccess, setSignUpSuccess] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  // Sync to the requested mode each time the modal opens.
  useEffect(() => {
    if (isOpen) setIsSignUp(defaultSignUp);
  }, [isOpen, defaultSignUp]);

  const isExpiredLink = authError === "otp_expired";
  const isUnconfirmed = authError === "email_not_confirmed" || emailError?.code === "email_not_confirmed";
  const showResendForm = isExpiredLink || isUnconfirmed;

  // Why the user was sent back here (session expired, bad callback). The resend
  // flow already explains itself in the title and description, and a live form
  // error is fresher than the one the redirect carried, so neither shows this.
  const redirectMessage =
    !showResendForm && !emailError ? getRedirectErrorMessage(authError) : null;

  const handleResend = async () => {
    if (!email) return;
    const result = await resend(email);
    if (result?.success) setResendSuccess(true);
  };

  const handleEmailSubmit = async (e) => {
    e.preventDefault();
    if (!email) return;
    if (showResendForm) {
      await handleResend();
      return;
    }
    if (!password) return;
    if (isSignUp) {
      const result = await signUp(email, password, next);
      if (result?.needsConfirmation) setSignUpSuccess(true);
    } else {
      signIn(email, password, next);
    }
  };

  const toggleMode = () => {
    setIsSignUp(!isSignUp);
    setSignUpSuccess(false);
    setResendSuccess(false);
    clearEmailError();
  };

  const handleClose = () => {
    setEmail("");
    setPassword("");
    setIsSignUp(false);
    setSignUpSuccess(false);
    setResendSuccess(false);
    clearEmailError();
    onClose();
  };

  const isLoading = googleLoading || emailLoading;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={showResendForm ? (isExpiredLink ? "Link Expired" : "Verify Your Email") : isSignUp ? "Create Account" : "Sign In"}
      showCloseButton
      darkBackdrop
      maxWidth="max-w-sm"
    >
      {/* Description */}
      <p className="text-sm text-slate mb-6">
        {showResendForm
          ? isExpiredLink
            ? "Your verification link has expired. Enter your email to receive a new one."
            : "Your email hasn't been verified yet. Enter your email to receive a new verification link."
          : isSignUp
            ? "Create your account to get started with Blot."
            : "Sign in to your Blot account."}
      </p>

      {/* Why the user landed back on the sign-in form */}
      {redirectMessage && (
        <div className="text-sm text-center text-ink bg-apricot/10 border border-apricot/30 rounded-md px-4 py-3 mb-4">
          {redirectMessage}
        </div>
      )}

      {/* Sign-up / resend success message */}
      {signUpSuccess || resendSuccess ? (
        <div className="text-sm text-center text-green-700 bg-green-50 border border-green-200 rounded-md px-4 py-3 mb-4">
          Check your email for a confirmation link to complete sign up.
        </div>
      ) : (
        <>
          {/* Email / Password form */}
          <form onSubmit={handleEmailSubmit} className="space-y-3 mb-4">
            <Input
              type="email"
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isLoading}
              autoComplete="email"
            />
            {!showResendForm && (
              <Input
                type="password"
                placeholder="Password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={isLoading}
                autoComplete={isSignUp ? "new-password" : "current-password"}
              />
            )}
            <button
              type="submit"
              disabled={isLoading || !email || (!showResendForm && !password)}
              className="w-full px-4 py-2.5 rounded-md bg-coal text-cream text-sm font-medium hover:bg-coal/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {showResendForm
                ? emailLoading ? "Sending..." : "Resend verification email"
                : emailLoading
                  ? isSignUp ? "Creating account..." : "Signing in..."
                  : isSignUp ? "Sign up" : "Sign in"}
            </button>
          </form>

          {/* Error display for email auth */}
          {emailError && !isUnconfirmed && (
            <div
              className={`text-sm text-center mb-4 ${
                emailError.code === "oauth_user"
                  ? "text-blue-600"
                  : "text-apricot"
              }`}
            >
              {emailError.message}

              {emailError.code === "oauth_user" && (
                <span className="block mt-1 text-slate">
                  Use the Google button below to sign in.
                </span>
              )}
            </div>
          )}
        </>
      )}

      {!showResendForm && (
        <>
          {/* Divider */}
          <div className="flex items-center gap-3 mb-4">
            <div className="flex-1 h-px bg-silver/50" />
            <span className="text-xs text-slate/60">or</span>
            <div className="flex-1 h-px bg-silver/50" />
          </div>

          {/* Google OAuth - with animated border */}
          <div className="relative">
            <AnimatedBorder />
            <button
              onClick={() => signInWithGoogle(next)}
              disabled={isLoading}
              className="relative w-full flex items-center justify-center gap-3 px-4 py-3 rounded-md hover:bg-coal/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <GoogleIcon className="w-5 h-5" />
              <span className="text-sm font-medium text-ink">
                {googleLoading ? "Loading..." : "Continue with Google"}
              </span>
            </button>
          </div>

          {/* Error display for Google auth */}
          <ErrorMessage message={googleError} className="mt-4 text-center" />

          {/* Toggle sign-in / sign-up */}
          <p className="text-sm text-slate text-center mt-5">
            {isSignUp ? "Already have an account?" : "Don't have an account?"}{" "}
            <button
              type="button"
              onClick={toggleMode}
              className="text-ink font-medium hover:underline"
            >
              {isSignUp ? "Sign in" : "Sign up"}
            </button>
          </p>
        </>
      )}
    </Modal>
  );
}
