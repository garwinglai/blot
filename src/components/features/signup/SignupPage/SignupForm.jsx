"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GoogleIcon, AnimatedBorder, ErrorMessage, Input } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";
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
 * ⚠️ Google sits ABOVE the email fields. Most people take it, and putting the
 * one-click path under two text inputs asks everyone to read past the slow way
 * to find the fast one. The landing modal has the opposite order for a reason
 * that does not apply here: there the email field had to be the first thing
 * under the heading or the modal read as an OAuth wall.
 */
export default function SignupForm() {
  const searchParams = useSearchParams();
  const next = searchParams.get("next");

  const { signInWithGoogle, loading: googleLoading, error: googleError } = useGoogleAuth();
  const { signUp, loading: emailLoading, error: emailError } = useEmailAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sent, setSent] = useState(false);

  const isLoading = googleLoading || emailLoading;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    const result = await signUp(email, password, next);
    if (result?.needsConfirmation) setSent(true);
  };

  // Log-in is still a modal on the landing page, so this hands the landing page
  // the instruction to open it rather than pointing at a route that does not
  // exist. `next` rides along so a bounced deep link survives the detour.
  const loginHref = next
    ? `/?login=1&next=${encodeURIComponent(next)}`
    : "/?login=1";

  // ⚠️ The seam needs a line. sand (#0b0a0e) beside paper (#151419) is one step
  // on the surface ramp, which is the right relationship — the form is the
  // raised half — but ten levels of value is not enough to read as an edge
  // across a full-height boundary. The hairline is what makes it a split rather
  // than a smudge.
  return (
    <div className="flex h-full flex-col justify-center bg-paper px-6 py-6 sm:px-10 sm:py-12 lg:border-l lg:border-silver/30 lg:px-12">
      <div className="mx-auto w-full max-w-sm">
        <Link href="/" className="inline-block" aria-label="Blot home">
          <Image src="/logo/wordmark-primary.png" alt="Blot" width={110} height={34} priority className="logo-light h-7 w-auto" />
          <Image src="/logo/wordmark-secondary.png" alt="Blot" width={110} height={34} priority className="logo-dark h-7 w-auto" />
        </Link>

        <h1 className="mt-5 text-[28px] sm:mt-10 font-bold leading-tight tracking-tight text-ink">
          {SIGNUP.form.title}
        </h1>
        <p className="mt-2 text-[15px] leading-relaxed text-slate">
          {SIGNUP.form.sub}
        </p>

        {sent ? (
          <div className="mt-8 rounded-md border border-sage/30 bg-sage/10 px-4 py-3 text-sm text-sage-deep">
            Check your email for a confirmation link to finish signing up.
          </div>
        ) : (
          <>
            <div className="relative mt-5 sm:mt-8">
              <AnimatedBorder />
              <button
                type="button"
                onClick={() => signInWithGoogle(next)}
                disabled={isLoading}
                className="relative flex w-full items-center justify-center gap-3 rounded-md px-4 py-3 transition-colors hover:bg-ink/5 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <GoogleIcon className="h-5 w-5" />
                <span className="text-sm font-medium text-ink">
                  {googleLoading ? "Loading..." : "Continue with Google"}
                </span>
              </button>
            </div>

            <div className="my-4 flex items-center gap-3 sm:my-5">
              <div className="h-px flex-1 bg-silver/50" />
              <span className="text-xs text-slate">or</span>
              <div className="h-px flex-1 bg-silver/50" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-2.5 sm:space-y-3">
              <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isLoading} autoComplete="email" />
              <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={isLoading} autoComplete="new-password" />
              <button
                type="submit"
                disabled={isLoading || !email || !password}
                className="w-full rounded-md bg-ink px-4 py-2.5 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {emailLoading ? "Creating account..." : "Continue with email"}
              </button>
            </form>

            {emailError && (
              <p className="mt-4 text-center text-sm text-apricot">{emailError.message}</p>
            )}
            <ErrorMessage message={googleError} className="mt-4 text-center" />
          </>
        )}

        <p className="mt-4 text-center text-sm text-slate sm:mt-6">
          Already have an account?{" "}
          <Link href={loginHref} className="font-medium text-ink hover:underline">
            Log in
          </Link>
        </p>

        <p className="mt-4 text-[12px] leading-relaxed text-slate sm:mt-8">
          By continuing you agree to our{" "}
          <Link href="/terms" className="text-ink hover:underline">Terms</Link> and{" "}
          <Link href="/privacy" className="text-ink hover:underline">Privacy Policy</Link>.
        </p>
      </div>
    </div>
  );
}
