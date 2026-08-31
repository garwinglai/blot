"use client";

import { useCallback, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

/**
 * Drives the sign-in modal on public pages, and sends sign-up somewhere else.
 *
 * ⚠️ THE TWO HALVES GO TO DIFFERENT PLACES NOW, and every CTA on the site routes
 * through here, so this hook is the only file that has to know that.
 *
 * Sign-up is a page. It used to be this same modal opened on its sign-up tab,
 * and an overlay hands every visitor a one-tap way to end the flow without
 * deciding anything — the X. /signup has no dismiss control, and it has room for
 * the argument that makes someone want an account.
 *
 * Log-in stays a modal. A returning user is mid-task: they clicked a thing, or
 * the platform bounced them with an expired session and a `next` they were
 * trying to reach. Navigating away for a password field throws that context out.
 */
export function useAuthGate() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const authError = searchParams.get("error");
  const next = searchParams.get("next");

  // ⚠️ `login=1` is how /signup reaches back in here. Log-in has no route to
  // link to, so the sign-up page sends the reader to "/" carrying an instruction
  // to open the modal on arrival. Without this the "Already have an account?"
  // link would drop them on the landing page with nothing open.
  const wantsLogin = searchParams.get("login") === "1";
  const returning = Boolean(authError || next || wantsLogin);

  const [isOpen, setIsOpen] = useState(returning);

  /**
   * ⚠️ "SIGN UP" NO LONGER GOES TO THE SIGN-UP FORM. It goes to /start, where
   * Blot reads the visitor's brand and landing page BEFORE asking them to create
   * anything, and the account is the last step rather than the first. The form
   * still lives at /signup and /start sends them there when they are ready.
   *
   * ⚠️ THIS ONE LINE IS THE WHOLE SWITCH, AND THE WHOLE ROLLBACK. Every CTA on
   * the site routes through this hook, which is why the split lives here and not
   * at the call sites. Putting `/signup` back reverts the entire onboarding-first
   * project in one edit, with no other file touched.
   * See docs/ONBOARDING-FIRST-PLAN.md.
   */
  const openSignup = useCallback(() => {
    router.push(next ? `/start?next=${encodeURIComponent(next)}` : "/start");
  }, [router, next]);

  const openLogin = useCallback(() => setIsOpen(true), []);

  const close = useCallback(() => {
    setIsOpen(false);
    // Drop the bounce context on the way out: a refresh shouldn't re-open the
    // modal, and the URL bar shouldn't keep an error the user just dismissed.
    if (returning) window.history.replaceState(null, "", window.location.pathname);
  }, [returning]);

  return { isOpen, openSignup, openLogin, close, authError, next };
}
