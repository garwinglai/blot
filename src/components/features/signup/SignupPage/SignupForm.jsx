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
 * Sign-up only, with no mode toggle: someone who came to create an account
 * must never end up looking at a sign-in form they did not ask for. Returning
 * users get a link out to the login modal instead.
 *
 * Email first, Google under the "or" rule, the same order as every other auth
 * surface (LoginModal, AdminLoginPage). A visitor crosses between these
 * surfaces in one session, so a mismatched order shows the same act two
 * different shapes minutes apart. If this ever changes, change it in all
 * three.
 */
/**
 * @param {"page"|"modal"} [props.variant="page"] where this is being rendered.
 *   One form, two frames, rather than two forms: /signup renders the page
 *   variant, /start opens the modal variant over the analysis so the visitor
 *   never leaves the report to create an account.
 *
 *   The modal variant drops the full-height centering, the `bg-paper` ground,
 *   the seam border and the home link, since those belong to a column that
 *   owns a whole screen and would fight the dialog's own chrome. Every other
 *   line is identical, deliberately.
 */
export default function SignupForm({ initialEmail = null, hasAnalysis = false, variant = "page" }) {
  const isModal = variant === "modal";
  const searchParams = useSearchParams();
  const next = searchParams.get("next");
  const pathname = usePathname();

  const { signInWithGoogle, loading: googleLoading, error: googleError } = useGoogleAuth();
  const { signUp, loading: emailLoading, error: emailError } = useEmailAuth();

  /**
   * /auth/callback can bounce back to this page in both directions:
   * `account_exists` is a sign-up refused because the address already has an
   * account, `email_not_found` is the log-in modal below refused because it
   * does not. app/signup/page.jsx has to let either bounce through, or it
   * redirects to /start and eats the message.
   */
  const authError = searchParams.get("error");

  /**
   * The Google sign-up /auth/callback turned away, held in state because the
   * address is stripped from the URL a tick later and this has to outlive it.
   *
   * No setter, deliberately: unlike the /start drawer there is nothing here to
   * close, so the notice stands until the reader acts on it. `useState` rather
   * than a value derived from `searchParams`, since this has to survive the
   * URL being rewritten below.
   */
  const [signupRefusal] = useState(() =>
    authError === "account_exists" ? { email: searchParams.get("email") || "" } : null,
  );
  /**
   * Every bounce opens the modal except the sign-up refusal, the same rule
   * /start follows. The others belong to someone who was trying to log in, so
   * opening the log-in form finishes their sentence. `account_exists` belongs
   * to someone who was trying to sign up and may have meant it, so it gets the
   * notice instead and both doors stay open.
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
   * The address comes off the URL as soon as it has been read. /auth/callback
   * has to send it through the address bar, since Google's account chooser is
   * the only thing that knew which account was picked, but it should not
   * survive in browser history or a pasted link. Not a router.push: that would
   * remount and lose the state above.
   */
  useEffect(() => {
    if (!authError) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("error");
    url.searchParams.delete("email");
    window.history.replaceState(null, "", url);
  }, [authError]);

  /**
   * Prefilled from the lead, since they already typed it. Editable, not
   * locked: the address they used to save their place is not necessarily the
   * one they want on the account.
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

  // The seam needs a line: sand beside paper is only one step on the surface
  // ramp, not enough contrast to read as an edge across a full-height
  // boundary without the hairline.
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

        {/* Above the form, because it changes which control is the right one.
            It is also the one thing on this page allowed to break the
            390x844 fit noted in SignupPage: a refusal someone has to scroll
            to is worse than a page that scrolls. */}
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
                {/* Bound to both of GoTrue's names for a taken address:
                    `email_exists` while email confirmation is on,
                    `user_already_exists` when it is off. That setting lives
                    in the Supabase dashboard, not this repo, so binding to
                    only one code risks "log in instead" silently going dead
                    if the toggle changes. */}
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
                 * `mode: "signup"` is what makes this button mean what it
                 * says. Google's OAuth is sign-in-or-sign-up with no switch,
                 * so without it an address that already has an account is
                 * signed straight in with nothing on screen saying so. `from`
                 * is where the refusal comes back to. See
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

        {/* Opens the modal here rather than navigating to "/?login=1": the
            landing page is a marketing page, a repaint and a lost `next` away
            from what they asked for, and the refusal notice above already
            opens the modal in place. */}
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

      {/* The same modal the rest of the site uses, not a second form: it
          carries mode=login (so /auth/callback rolls back an account it
          would otherwise silently create), the "No account found" message,
          and the resend flow for an unconfirmed address. */}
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
