"use client";

import { useEffect, useState } from "react";
import { CONSENT_KEY, CONSENT_EVENT } from "./CookieBanner";

// True while the cookie banner is on screen. Anything else docked to the bottom
// edge reads this and lifts clear of it, then drops back the moment consent is
// answered. The banner takes the bottom LEFT on desktop, so only the left-hand
// dock (Back to top) has to move there — on a phone the banner spans the full
// width and everything moves.
//
// Both this and the banner itself decide on mount, so the page settles once.
export function useCookieBannerUp() {
  const [isUp, setIsUp] = useState(false);

  useEffect(() => {
    setIsUp(!localStorage.getItem(CONSENT_KEY));
    const clear = () => setIsUp(false);
    window.addEventListener(CONSENT_EVENT, clear);
    return () => window.removeEventListener(CONSENT_EVENT, clear);
  }, []);

  return isUp;
}
