"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "motion/react";
import { GoogleIcon, AnimatedBorder, ErrorMessage } from "@/components/ui";
import { useGoogleAuth } from "@/hooks";
import { SIGNUP } from "@/content/signup";
import { ExistingAccountNotice } from "@/components/features/auth";
import EmailSignupForm from "./EmailSignupForm";

/**
 * Two doors, and nothing else until one is chosen.
 *
 * ⚠️ THE FIELDS START HIDDEN ON PURPOSE. The form this replaced opened on an
 * email box, a password box, a rule and a Google button — four controls for what
 * is really one decision, with the fast path (most people take Google) sitting
 * below the slow one. Asking the decision first means the visitor reads two
 * lines instead of scanning a form, and whichever door they pick is the only
 * one that costs them any typing.
 *
 * ⚠️ EMAIL EXPANDS, IT DOES NOT REPLACE. Swapping the screen for the email form
 * would hide Google behind a back button, which punishes a misclick on the very
 * last step of onboarding. The fields open under the button that revealed them
 * and Google stays exactly where it was.
 *
 * ⚠️ THE COPY COMES FROM content/signup.js, NOT FROM HERE. This surface and
 * /signup make the same promise above the same act, and the whole reason that
 * file exists is so the two cannot drift into two different offers.
 *
 * ⚠️ BOTH DOORS ANSWER "YOU ALREADY HAVE AN ACCOUNT" THE SAME WAY, AND THEY HAVE
 * TO. Email finds out locally (GoTrue reports the address is taken, see
 * EmailSignupForm) and Google can only find out on the server after the round
 * trip (/auth/callback bounces back with `account_exists`, see
 * ExistingAccountNotice). Two different discoveries, one sentence and one link
 * that opens the log-in modal in place — because to the reader it is the same
 * dead end, and a version that navigates away from one and not the other is how
 * somebody loses a twenty-minute onboarding on the last step.
 *
 * @param {object} props
 * @param {{ email: string }|null} [props.existingAccount] set only when a Google
 *   sign-up was refused because that address already has an account. Null in
 *   every other case, which is nearly all of them.
 * @param {(email?: string) => void} props.onLogin opens the log-in modal on this
 *   page, prefilled. Never a link out: /start is where their analysis is.
 */
export default function SignupChoice({
  email,
  hasAnalysis,
  next,
  onSent,
  existingAccount,
  onLogin,
}) {
  const [emailOpen, setEmailOpen] = useState(false);
  /**
   * ⚠️ THE CLIP IS FOR THE ANIMATION ONLY, AND IT HAS TO LET GO AFTERWARDS.
   * Animating `height: 0 → auto` needs `overflow-hidden` or the content spills
   * while the box is still short. But `Input`'s focus state is `ring-2` +
   * `focus:border-transparent`, and a Tailwind ring is a box-shadow drawn
   * OUTSIDE the border box — so against a `w-full` field the clip shaves the
   * focus highlight off both edges, and the whole focus indicator is that ring.
   * A permanently clipped container is an accessibility bug wearing a
   * transition's clothes. Dropped the moment the reveal finishes.
   */
  const [revealed, setRevealed] = useState(false);
  const { signInWithGoogle, loading: googleLoading, error: googleError } = useGoogleAuth();
  /**
   * ⚠️ WHERE TO COME BACK TO, WHICH IS NOT WHERE `next` GOES. `next` is where a
   * SUCCESSFUL signup lands; a REFUSED one has to return to the page holding the
   * analysis this reader has been watching for twenty minutes. Read from the
   * router rather than hardcoded to "/start" so the drawer keeps working if it
   * is ever mounted anywhere else.
   */
  const pathname = usePathname();

  return (
    <>
      <h2 className="text-[20px] font-bold leading-tight tracking-tight text-ink">
        {SIGNUP.form.title}
      </h2>
      <p className="mt-2 text-[15px] leading-relaxed text-slate">
        {hasAnalysis ? SIGNUP.form.sub : SIGNUP.form.subFallback}
      </p>

      {/* Above the buttons, because it changes which of them is the right one. */}
      {existingAccount && (
        <div className="mt-6">
          <ExistingAccountNotice email={existingAccount.email} onLogin={onLogin} />
        </div>
      )}

      <div className="mt-6">
        {emailOpen ? (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            transition={{ duration: 0.25, ease: [0.25, 0.1, 0.25, 1] }}
            onAnimationComplete={() => setRevealed(true)}
            className={revealed ? "" : "overflow-hidden"}
          >
            <EmailSignupForm
              initialEmail={email}
              next={next}
              disabled={googleLoading}
              onSent={onSent}
              onLogin={onLogin}
            />
          </motion.div>
        ) : (
          <button
            type="button"
            onClick={() => setEmailOpen(true)}
            disabled={googleLoading}
            className="w-full rounded-md bg-ink px-4 py-3 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Sign up with email
          </button>
        )}
      </div>

      <div className="my-4 flex items-center gap-3">
        <div className="h-px flex-1 bg-silver/50" />
        <span className="text-xs text-slate">or</span>
        <div className="h-px flex-1 bg-silver/50" />
      </div>

      <div className="relative">
        <AnimatedBorder />
        <button
          type="button"
          /**
           * ⚠️ `mode: "signup"` IS WHAT MAKES THIS BUTTON MEAN WHAT IT SAYS.
           * Without it Google signs an existing account straight in and the
           * reader is dropped into someone's — their own — established workspace
           * with no explanation, while the lead claim overwrites its brand kit
           * with the analysis they just watched. `from` is where the refusal
           * comes back to. See lib/auth/rejectExistingOAuthSignup.js.
           */
          onClick={() => signInWithGoogle(next, { mode: "signup", from: pathname })}
          disabled={googleLoading}
          className="relative flex w-full items-center justify-center gap-3 rounded-md px-4 py-3 transition-colors hover:bg-ink/5 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <GoogleIcon className="h-5 w-5" />
          <span className="text-sm font-medium text-ink">
            {googleLoading ? "Loading..." : "Continue with Google"}
          </span>
        </button>
      </div>

      <ErrorMessage message={googleError} className="mt-4 text-center" />

      <p className="mt-6 text-[12px] leading-relaxed text-slate">
        By continuing you agree to our{" "}
        <Link href="/terms" className="text-ink hover:underline">Terms</Link> and{" "}
        <Link href="/privacy" className="text-ink hover:underline">Privacy Policy</Link>.
      </p>
    </>
  );
}
