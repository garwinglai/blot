"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { GoogleIcon, AnimatedBorder, Modal, ErrorMessage, Input } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";
import { getRedirectErrorMessage } from "@/lib/utils/authErrors";
import { signupPath } from "@/lib/auth/signupPath";
import AuthErrorHint from "./AuthErrorHint";

/**
 * Log-in, and only log-in.
 *
 * ⚠️ THE SIGN-UP TAB IS GONE. This used to be one modal with a toggle, and
 * sign-up now lives at /signup for a reason that applies to the toggle too: an
 * overlay gives a visitor a one-tap way out of a decision, and a form that can
 * silently turn into a different form is the same hazard. "Don't have an
 * account?" is a link out, not a mode switch.
 *
 * ⚠️ LOG-IN STAYS A MODAL DELIBERATELY. Everyone who opens this is mid-task:
 * they clicked Log in, or the platform bounced them here with an expired session
 * and a `next` they were trying to reach. A full navigation for a password field
 * throws that away. Nobody is being persuaded here, so there is nothing a page
 * would have room for that this does not.
 *
 * It still carries the resend and expired-link flows, because both of those
 * arrive by the same bounce and belong to someone who already has an account.
 */
/**
 * @param {object} props
 * @param {string} [props.initialEmail] an address the caller already knows is
 *   the right one — the reader typed it into a signup form that came back
 *   "already exists", or Google handed it back on a refused sign-up. Optional,
 *   and empty on every surface that opens this modal cold.
 */
export default function LoginModal({ isOpen, onClose, authError, next, initialEmail }) {
  /**
   * ⚠️ READ HERE RATHER THAN PASSED IN, SO EVERY MOUNT SITE GETS IT. This modal
   * now opens on the landing page, /blog, the free tools and /start, and a
   * refused Google login has to return to whichever one the reader was on. A
   * prop would mean four call sites to keep correct and one that silently is
   * not; the component already knows where it is.
   */
  const pathname = usePathname();
  const { signInWithGoogle, loading: googleLoading, error: googleError } = useGoogleAuth();
  const {
    signIn,
    resend,
    loading: emailLoading,
    error: emailError,
    clearError: clearEmailError,
  } = useEmailAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resendSuccess, setResendSuccess] = useState(false);

  /**
   * ⚠️ ON OPEN, NOT ON MOUNT, WHICH IS THE WHOLE REASON THIS IS AN EFFECT AND
   * NOT A `useState` INITIALIZER. This modal is mounted permanently and opened
   * by a flag, so an initializer runs once — while the reader is still typing
   * their password into a signup form, long before we know their address is
   * taken — and the prefill would silently never happen. Same failure the
   * industry gate had.
   *
   * It only ever runs on the transition into open, so it cannot fight someone
   * typing a different address afterwards. `handleClose` clears the field, so
   * the next open starts from this again rather than from a stale value.
   */
  useEffect(() => {
    if (isOpen && initialEmail) setEmail(initialEmail);
  }, [isOpen, initialEmail]);

  const signupHref = signupPath(next);

  const isExpiredLink = authError === "otp_expired";
  const isUnconfirmed =
    authError === "email_not_confirmed" || emailError?.code === "email_not_confirmed";
  const showResendForm = isExpiredLink || isUnconfirmed;

  // Why the user was sent back here (session expired, bad callback). The resend
  // flow already explains itself in the title and description, and a live form
  // error is fresher than the one the redirect carried, so neither shows this.
  const redirectMessage =
    !showResendForm && !emailError ? getRedirectErrorMessage(authError) : null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email) return;
    if (showResendForm) {
      const result = await resend(email);
      if (result?.success) setResendSuccess(true);
      return;
    }
    if (!password) return;
    signIn(email, password, next);
  };

  const handleClose = () => {
    setEmail("");
    setPassword("");
    setResendSuccess(false);
    clearEmailError();
    onClose();
  };

  const isLoading = googleLoading || emailLoading;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={showResendForm ? (isExpiredLink ? "Link Expired" : "Verify Your Email") : "Sign In"}
      showCloseButton
      darkBackdrop
      maxWidth="max-w-sm"
    >
      <p className="mb-6 text-sm text-slate">
        {showResendForm
          ? isExpiredLink
            ? "Your verification link has expired. Enter your email to receive a new one."
            : "Your email hasn't been verified yet. Enter your email to receive a new verification link."
          : "Sign in to your Blot account."}
      </p>

      {redirectMessage && (
        <div className="mb-4 rounded-md border border-apricot/30 bg-apricot/10 px-4 py-3 text-center text-sm text-ink">
          {redirectMessage}
          <AuthErrorHint code={authError} signupHref={signupHref} />
        </div>
      )}

      {resendSuccess ? (
        <div className="mb-4 rounded-md border border-sage/30 bg-sage/10 px-4 py-3 text-center text-sm text-sage-deep">
          Check your email for a confirmation link.
        </div>
      ) : (
        <>
          <form onSubmit={handleSubmit} className="mb-4 space-y-3">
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
                autoComplete="current-password"
              />
            )}
            <button
              type="submit"
              disabled={isLoading || !email || (!showResendForm && !password)}
              // bg-ink/text-paper, never bg-coal/text-cream: coal is a FIXED
              // anchor and this modal is bg-raised, so a coal button is a label
              // on nothing in dark mode. See StartCta for the full note.
              className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {showResendForm
                ? emailLoading ? "Sending..." : "Resend verification email"
                : emailLoading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          {emailError && !isUnconfirmed && (
            <div
              className={`mb-4 text-center text-sm ${
                emailError.code === "oauth_user" ? "text-plum" : "text-apricot"
              }`}
            >
              {emailError.message}
              <AuthErrorHint code={emailError.code} signupHref={signupHref} />
            </div>
          )}
        </>
      )}

      {!showResendForm && (
        <>
          <div className="mb-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-silver/50" />
            <span className="text-xs text-slate">or</span>
            <div className="h-px flex-1 bg-silver/50" />
          </div>

          <div className="relative">
            <AnimatedBorder />
            <button
              onClick={() => signInWithGoogle(next, { mode: "login", from: pathname })}
              disabled={isLoading}
              className="relative flex w-full items-center justify-center gap-3 rounded-md px-4 py-3 transition-colors hover:bg-ink/5 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <GoogleIcon className="h-5 w-5" />
              <span className="text-sm font-medium text-ink">
                {googleLoading ? "Loading..." : "Continue with Google"}
              </span>
            </button>
          </div>

          <ErrorMessage message={googleError} className="mt-4 text-center" />

          <p className="mt-5 text-center text-sm text-slate">
            Don&apos;t have an account?{" "}
            <Link href={signupHref} className="font-medium text-ink hover:underline">
              Sign up
            </Link>
          </p>
        </>
      )}
    </Modal>
  );
}
