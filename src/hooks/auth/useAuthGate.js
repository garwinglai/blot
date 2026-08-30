"use client";

import { useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Drives the sign-in modal on public pages.
 *
 * Most visitors open it by clicking a CTA, and they want to sign up. But the
 * platform also bounces people back here — an expired session, a deep link they
 * weren't signed in for, a dead email link — and those arrive carrying `error`
 * and `next` in the URL. Those visitors already have an account and are trying
 * to get somewhere, so the modal opens on its own, in sign-in mode, and says
 * what happened.
 */
export function useAuthGate() {
  const searchParams = useSearchParams();
  const authError = searchParams.get("error");
  const next = searchParams.get("next");
  const returning = Boolean(authError || next);

  const [isOpen, setIsOpen] = useState(returning);
  const [defaultSignUp, setDefaultSignUp] = useState(!returning);

  const openSignup = useCallback(() => {
    setDefaultSignUp(true);
    setIsOpen(true);
  }, []);

  // ⚠️ THE SAME MODAL, OPENED ON THE OTHER TAB. The nav's Log in is for people
  // who already have an account, and dropping them on the sign-up form makes
  // them find the switch themselves — the one moment on the page where the
  // visitor has told us exactly which of the two they want.
  const openLogin = useCallback(() => {
    setDefaultSignUp(false);
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    // Drop the bounce context on the way out: a refresh shouldn't re-open the
    // modal, and the URL bar shouldn't keep an error the user just dismissed.
    if (returning) window.history.replaceState(null, "", window.location.pathname);
  }, [returning]);

  return { isOpen, openSignup, openLogin, close, authError, next, defaultSignUp };
}
