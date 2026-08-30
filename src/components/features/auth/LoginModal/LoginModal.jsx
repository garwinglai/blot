"use client";

import { useState, useEffect } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { GoogleIcon, AnimatedBorder, Modal, ErrorMessage, Input } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";
import { getRedirectErrorMessage } from "@/lib/utils/authErrors";
import AuditOffer from "./AuditOffer";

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

  // The offer only rides along with a fresh sign-up.
  //
  // A returning user is here because something bounced them (expired session,
  // dead email link, a deep link they weren't signed in for) and they arrive
  // with the modal already open in sign-in mode. Selling a free audit to
  // someone who has an account and is trying to get back into it is answering
  // a question they didn't ask, so sign-in, resend and expired-link all keep
  // the original narrow modal exactly as it was.
  const showOffer = isSignUp && !showResendForm;

  const title = showResendForm
    ? isExpiredLink
      ? "Link Expired"
      : "Verify Your Email"
    : isSignUp
      ? "Create Account"
      : "Sign In";

  // The form, identical in both layouts. Built once and placed into either the
  // narrow modal or the right half of the wide one, so the two can't drift.
  const authColumn = (
    <>
      {/* Description. The wide layout drops it: the left column has already
          made the case, and "Create your account to get started with Blot"
          under a heading that says Create your account is one line saying
          nothing twice. */}
      {!showOffer && (
        <p className="text-sm text-slate mb-6">
          {showResendForm
            ? isExpiredLink
              ? "Your verification link has expired. Enter your email to receive a new one."
              : "Your email hasn't been verified yet. Enter your email to receive a new verification link."
            : isSignUp
              ? "Create your account to get started with Blot."
              : "Sign in to your Blot account."}
        </p>
      )}

      {/* Why the user landed back on the sign-in form */}
      {redirectMessage && (
        <div className="text-sm text-center text-ink bg-apricot/10 border border-apricot/30 rounded-md px-4 py-3 mb-4">
          {redirectMessage}
        </div>
      )}

      {/* Sign-up / resend success message */}
      {signUpSuccess || resendSuccess ? (
        <div className="text-sm text-center text-sage-deep bg-sage/10 border border-sage/30 rounded-md px-4 py-3 mb-4">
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
              // ⚠️ bg-ink/text-paper, NOT bg-coal/text-cream. Same fix StartCta
              // carries and for the same reason: coal and cream are the two
              // FIXED anchors in the palette and do not flip with the theme, so
              // a coal button (#2a2a2e) painted on this modal's raised surface
              // (#2b2934 in dark) was a label floating on nothing. ink and paper
              // DO flip, and as a pair: near-black on near-white in light,
              // near-white on near-black in dark, ~15:1 both ways. This is the
              // primary signup control on the site and it had no fill.
              className="w-full px-4 py-2.5 rounded-md bg-ink text-paper text-sm font-medium hover:opacity-90 transition-opacity disabled:opacity-50 disabled:cursor-not-allowed"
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
                  ? "text-plum"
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
            <span className="text-xs text-slate">or</span>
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
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      // The wide layout owns its own header. Modal's title row would span both
      // columns, which puts "Create Account" above a left column that already
      // has a headline of its own, and its close button lands at the far left
      // when there is no title to push it right.
      title={showOffer ? undefined : title}
      showCloseButton={!showOffer}
      darkBackdrop
      // ⚠️ 2xl, not 3xl. The width has to follow the offer panel's content: at
      // 3xl the left column was wide enough that a two-line headline and one
      // sentence sat in ~130px of dead space above and below, which reads as a
      // modal sized for content that got deleted rather than as breathing room.
      // Narrower makes the headline wrap to three lines and the two columns end
      // near enough together to look deliberate. If the panel ever grows back,
      // this goes back up with it.
      maxWidth={showOffer ? "max-w-2xl" : "max-w-sm"}
    >
      {showOffer ? (
        <div className="relative grid gap-10 md:grid-cols-2 md:gap-8">
          <button
            onClick={handleClose}
            className="absolute top-0 right-0 p-1 hover:bg-coal/10 rounded transition-colors"
            aria-label="Close modal"
          >
            <XMarkIcon className="w-5 h-5 text-slate" />
          </button>

          <AuditOffer />

          {/* Offer first on a phone, form second. They tapped a button that
              named the offer, so it is the continuation of what they clicked,
              and it is short enough that the email field stays on screen.

              ⚠️ The rule TURNS, it does not disappear. It is one border on this
              column that is a top edge while the columns are stacked and a left
              edge once they sit side by side, so the same hairline separates
              the offer from the form at every width. It used to be md:border-l
              only, which left the phone layout with two blocks of text running
              into each other and nothing saying where one ended.

              ⚠️ THE AIR AROUND IT IS WHAT MAKES IT A DIVIDER. The offer list is
              already three plum rules in a stack, so a fourth hairline on the
              same 50px rhythm just reads as a fourth item. gap-10 above plus
              pt-10 below puts it in ~80px of space against that 50px, which is
              the ratio that says "different kind of line". Desktop keeps gap-8:
              there the rule is vertical and has nothing to be confused with. */}
          <div className="border-t border-silver/50 pt-10 md:border-t-0 md:border-l md:pt-0 md:pl-8">
            <h3 className="text-lg font-medium text-ink mb-5">Create your account</h3>
            {authColumn}
          </div>
        </div>
      ) : (
        authColumn
      )}
    </Modal>
  );
}
