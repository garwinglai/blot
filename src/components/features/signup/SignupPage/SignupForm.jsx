"use client";

import { useEffect, useId, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { GoogleIcon, AnimatedBorder, ErrorMessage, Input } from "@/components/ui";
import { ExistingAccountNotice, LoginModal } from "@/components/features/auth";
import { useGoogleAuth, useEmailAuth } from "@/hooks";
import { PASSWORD_RULE_HINT } from "@/lib/utils/authErrors";
import { SIGNUP } from "@/content/signup";

/**
 * The right third: the only thing on this page a visitor can do.
 *
 * ⚠️ SIGN-UP ONLY. There is no mode toggle here and there must not be one. This
 * page exists because a modal is one X away from nothing, and a form that can
 * quietly become a different form is the same problem wearing a different hat —
 * someone who came to create an account should never end up looking at a
 * sign-in form they did not ask for. Returning users get a link out to the
 * modal, which is where log-in lives.
 *
 * ⚠️ EMAIL FIRST, GOOGLE UNDER THE RULE — THE SAME ORDER AS EVERY OTHER AUTH
 * SURFACE. LoginModal and AdminLoginPage both put the email fields directly
 * under the heading and Google below the "or", and this page used to be the one
 * exception, on the argument that most people take Google and should not read
 * past the slow path to find the fast one. That argument is real, but it is not
 * worth showing a visitor two different shapes for the same act inside one
 * session: they arrive here from the login modal's "Sign up" link and go back
 * out through "Already have an account?", so the two forms are seen minutes
 * apart. One order, everywhere. If this ever flips back, flip all three.
 */
/**
 * @param {"page"|"modal"} [props.variant="page"] where this is being rendered.
 *   ⚠️ ONE FORM, TWO FRAMES, RATHER THAN TWO FORMS. /signup renders the page
 *   variant; /start opens the modal one over the analysis so the visitor never
 *   leaves the report they are being asked to pay for with an account. Copying
 *   the form would mean two places to wire auth, two places to fix a bug, and
 *   two subtly different promises above the same button.
 *
 *   The modal variant drops the full-height centering, the `bg-paper` ground,
 *   the seam border and the home link — all four belong to a column that owns a
 *   whole screen, and inside a dialog they fight the dialog's own chrome. Every
 *   other line is identical, deliberately.
 */
export default function SignupForm({ initialEmail = null, hasAnalysis = false, variant = "page" }) {
  const isModal = variant === "modal";
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const pathname = usePathname();

  const { signInWithGoogle, loading: googleLoading, error: googleError } = useGoogleAuth();
  const { signUp, loading: emailLoading, error: emailError } = useEmailAuth();

  /**
   * ⚠️ /auth/callback CAN BOUNCE BACK TO THIS PAGE IN BOTH DIRECTIONS, so it has
   * to be able to answer both. `account_exists` is a sign-up refused because the
   * address already has an account; `email_not_found` is the log-in modal below
   * refused because it does not. The page's own front door lets either through —
   * see app/signup/page.jsx, which would otherwise redirect the bounce to /start
   * and eat the message.
   */
  const authError = searchParams.get("error");

  /**
   * The Google sign-up /auth/callback turned away, held in state because the
   * address is stripped from the URL a tick later and this has to outlive it.
   *
   * ⚠️ NO SETTER, DELIBERATELY. Unlike the /start drawer there is nothing here
   * to close, so the notice stands until the reader acts on it. `useState` is
   * still the right tool rather than a value derived from `searchParams`: this
   * has to survive the URL being rewritten below, and depending on whether Next
   * re-reads its params after a manual `replaceState` is the kind of subtlety
   * that breaks on an upgrade with no test to catch it.
   */
  const [signupRefusal] = useState(() =>
    authError === "account_exists" ? { email: searchParams.get("email") || "" } : null,
  );
  /**
   * ⚠️ EVERY BOUNCE OPENS THE MODAL EXCEPT THE SIGN-UP REFUSAL, which is the
   * same rule /start follows. The others belong to someone who was trying to log
   * in, so opening the log-in form finishes their sentence. `account_exists`
   * belongs to someone who was trying to sign up and may have meant it, so it
   * gets the notice and both doors stay open.
   */
  const [loginOpen, setLoginOpen] = useState(Boolean(authError) && !signupRefusal);
  // Which address the log-in form opens on, set by whichever dead end sent them
  // there. Nobody retypes an address we already know is the right one.
  const [loginEmail, setLoginEmail] = useState("");

  const openLogin = (address) => {
    setLoginEmail(address || "");
    setLoginOpen(true);
  };

  /**
   * ⚠️ THE ADDRESS COMES OFF THE URL THE MOMENT IT HAS BEEN READ. /auth/callback
   * has to send it through the address bar — Google's account chooser is the only
   * thing that knew which account was picked — but there is no reason for
   * someone's email to survive in their history or in a link they paste to a
   * colleague. Not a router.push: that would remount and lose the state above.
   */
  useEffect(() => {
    if (!authError) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    url.searchParams.delete("email");
    window.history.replaceState(null, "", url);
  }, [authError]);

  /**
   * ⚠️ PREFILLED FROM THE LEAD, BECAUSE THEY ALREADY TYPED IT. Asking for the
   * same address twice in one flow is the clearest possible signal that the
   * thing they just spent two minutes with was not paying attention. Editable,
   * not locked: the address they used to save their place is not necessarily
   * the one they want on the account.
   */
  const [email, setEmail] = useState(initialEmail || "");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);
  const hintId = useId();

  const isLoading = googleLoading || emailLoading;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    const result = await signUp(email, password, next);
    if (result?.needsConfirmation) setSent(true);
  };

  // ⚠️ The seam needs a line. sand (#0b0a0e) beside paper (#151419) is one step
  // on the surface ramp, which is the right relationship — the form is the
  // raised half — but ten levels of value is not enough to read as an edge
  // across a full-height boundary. The hairline is what makes it a split rather
  // than a smudge.
  return (
    <div
      className={isModal
        ? ""
        : "flex h-full flex-col justify-center bg-paper px-6 py-6 sm:px-10 sm:py-12 lg:border-l lg:border-silver/30 lg:px-12"}
    >
      <div className={isModal ? "w-full" : "mx-auto w-full max-w-sm"}>
        {/* The wordmark is a way OUT of the page. In a dialog the way out is the
            close control, and a second one that navigates away mid-signup is a
            trapdoor rather than a convenience. */}
        {!isModal && (
          <Link href="/" className="inline-block" aria-label="Blot home">
            <Image src="/logo/wordmark-primary.png" alt="Blot" width={110} height={34} priority className="logo-light h-7 w-auto" />
            <Image src="/logo/wordmark-secondary.png" alt="Blot" width={110} height={34} priority className="logo-dark h-7 w-auto" />
          </Link>
        )}

        {/* The dialog supplies its own title, so the h1 would be a second one.
            Sized down and demoted rather than repeated. */}
        <h1 className={isModal
          ? "text-[20px] font-bold leading-tight tracking-tight text-ink"
          : "mt-5 text-[28px] sm:mt-10 font-bold leading-tight tracking-tight text-ink"}
        >
          {SIGNUP.form.title}
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate">
          {hasAnalysis ? SIGNUP.form.sub : SIGNUP.form.subFallback}
        </p>

        {/* ⚠️ ABOVE THE FORM, BECAUSE IT CHANGES WHICH CONTROL IS THE RIGHT ONE.
            It is also the one thing on this page allowed to break the 390x844
            fit noted in SignupPage: it appears only for someone we have just
            turned away, and a refusal they have to scroll to is worse than a
            page that scrolls. */}
        {signupRefusal && (
          <div className="mt-5">
            <ExistingAccountNotice email={signupRefusal.email} onLogin={openLogin} />
          </div>
        )}

        {sent ? (
          <div className="mt-8 rounded-md border border-sage/30 bg-sage/10 px-4 py-3 text-sm text-sage-deep">
            Check your email for a confirmation link to finish signing up.
          </div>
        ) : (
          <>
            <form onSubmit={handleSubmit} className="mt-5 space-y-2.5 sm:mt-8 sm:space-y-3">
              <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isLoading} autoComplete="email" />
              <div>
                <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={isLoading} autoComplete="new-password" aria-describedby={hintId} />
                {/* The same rules as the /start drawer, from the same constant.
                    Two signup surfaces stating different requirements for one
                    policy is the drift content/signup.js exists to prevent. */}
                <p id={hintId} className="mt-1.5 text-xs text-slate">{PASSWORD_RULE_HINT}</p>
              </div>
              <button
                type="submit"
                disabled={isLoading || !email || !password}
                className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {emailLoading ? "Creating account..." : "Continue with email"}
              </button>
            </form>

            {/* Each error sits directly under the control that produced it, so
                the rule never separates a failure from the button it belongs to. */}
            {emailError && (
              <div className="mt-4 text-center">
                <p className="text-sm text-apricot">{emailError.message}</p>
                {/* ⚠️ THE WAY OUT APPEARS ONLY WHEN IT IS THE ANSWER, and it is
                    bound to BOTH of GoTrue's names for a taken address:
                    `email_exists` while email confirmation is on and
                    `user_already_exists` when it is off. That setting lives in
                    the Supabase dashboard rather than in this repo, so binding
                    it to one code means a toggle nobody deployed can silently
                    turn "log in instead" into a dead end. */}
                {(emailError.code === "email_exists" ||
                  emailError.code === "user_already_exists") && (
                  <button
                    type="button"
                    onClick={() => openLogin(email)}
                    className="mt-1 text-sm font-medium text-ink hover:underline"
                  >
                    Log in instead
                  </button>
                )}
              </div>
            )}

            <div className="my-4 flex items-center gap-3 sm:my-5">
              <div className="h-px flex-1 bg-silver/50" />
              <span className="text-xs text-slate">or</span>
              <div className="h-px flex-1 bg-silver/50" />
            </div>

            <div className="relative">
              <AnimatedBorder />
              <button
                type="button"
                /**
                 * ⚠️ `mode: "signup"` IS WHAT MAKES THIS BUTTON MEAN WHAT IT
                 * SAYS. Google's OAuth is sign-in-or-sign-up with no switch, so
                 * without it an address that already has an account is signed
                 * straight in and nothing on screen ever says so — on a page
                 * whose entire content is the word "Sign up". `from` is where
                 * the refusal comes back to. See
                 * lib/auth/rejectExistingOAuthSignup.js.
                 */
                onClick={() => signInWithGoogle(next, { mode: "signup", from: pathname })}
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
          </>
        )}

        {/* ⚠️ IT OPENS THE MODAL HERE, IT DOES NOT NAVIGATE TO "/?login=1".
            Log-in still lives in a modal rather than on this page, which was
            always the reasoning — but it used to be delivered by sending the
            reader to the LANDING PAGE carrying an instruction to open it there,
            which is a marketing page, a repaint and a lost `next` away from
            what they asked for. It also left one screen with two log-in
            controls behaving differently, since the refusal notice above opens
            the modal in place. */}
        <p className="mt-4 text-center text-sm text-slate sm:mt-6">
          Already have an account?{" "}
          <button
            type="button"
            onClick={() => openLogin(email)}
            className="font-medium text-ink hover:underline"
          >
            Log in
          </button>
        </p>

        <p className="mt-4 text-[12px] leading-relaxed text-slate sm:mt-8">
          By continuing you agree to our{" "}
          <Link href="/terms" className="text-ink hover:underline">Terms</Link> and{" "}
          <Link href="/privacy" className="text-ink hover:underline">Privacy Policy</Link>.
        </p>
      </div>

      {/* ⚠️ THE SAME MODAL THE REST OF THE SITE USES, NOT A SECOND FORM. It
          carries the things this page would otherwise have to grow its own
          versions of: Google sent with mode=login so /auth/callback rolls back
          an account it would silently have created, "No account found with that
          email" on the way back, and the resend flow for an unconfirmed
          address. */}
      <LoginModal
        isOpen={loginOpen}
        onClose={() => setLoginOpen(false)}
        authError={authError}
        next={next}
        initialEmail={loginEmail}
      />
    </div>
  );
}
