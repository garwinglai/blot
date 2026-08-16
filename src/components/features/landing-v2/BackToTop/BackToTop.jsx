"use client";

import { useState, useEffect } from "react";
import { ArrowUpIcon } from "@heroicons/react/24/outline";
import { useCookieBannerUp } from "../../landing/CookieBanner";

// Fixed button that fades in once the user scrolls past a screen and
// smooth-scrolls back to the top. Sits bottom LEFT: the money-back challenge
// widget owns the bottom right, and a card that wide would bury this.
//
// The cookie banner now shares this corner, so this rides above it until consent
// is answered and then drops back into place.
export default function BackToTop() {
  const [visible, setVisible] = useState(false);
  const bannerUp = useCookieBannerUp();

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > window.innerHeight * 0.6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <button
      type="button"
      onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
      aria-label="Back to top"
      className={`fixed left-6 z-40 flex h-11 w-11 items-center justify-center rounded-full border border-ink/10 bg-paper/90 text-ink shadow-md backdrop-blur-sm transition-all duration-200 hover:bg-paper hover:shadow-lg ${
        bannerUp ? "bottom-[11.5rem] md:bottom-[10.5rem]" : "bottom-6"
      } ${
        visible ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-2"
      }`}
    >
      <ArrowUpIcon className="h-5 w-5" />
    </button>
  );
}
