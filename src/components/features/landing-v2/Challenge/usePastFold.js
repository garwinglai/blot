"use client";

import { useState, useEffect } from "react";

// True once the reader has scrolled past the first screen. Same 0.6 viewport
// trigger Back to top uses, so the two things that share the bottom of the
// screen arrive together instead of one chasing the other.
//
// Off (`enabled` false) it never listens and always answers false, which is what
// the in-app dock wants: there the card is not competing with a hero.
export default function usePastFold(enabled) {
  const [pastFold, setPastFold] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const onScroll = () => setPastFold(window.scrollY > window.innerHeight * 0.6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [enabled]);

  return pastFold;
}
