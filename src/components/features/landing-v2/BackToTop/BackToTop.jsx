"use client";

import { useState, useEffect } from "react";
import { ArrowUpIcon } from "@heroicons/react/24/outline";

// Fixed button that fades in once the user scrolls past a screen and
// smooth-scrolls back to the top.
//
// ⚠️ BOTTOM RIGHT. It used to sit bottom LEFT, and the comment here said that was
// because the money-back challenge widget owned the bottom right. That has not
// been true for a while: ChallengeWidget is mounted in (platform)/layout.jsx, so
// it renders for signed-in users and never on this page. The corner was empty and
// the button was hiding from a neighbour that had moved out.
//
// Right is also where it belongs on its own merits — it is the corner a
// right-handed thumb reaches on a phone, and the one every other site puts this
// control in, so it costs a reader nothing to find.
export default function BackToTop() {
  const [visible, setVisible] = useState(false);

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
      className={`fixed bottom-6 right-6 z-40 flex h-11 w-11 items-center justify-center rounded-md border border-ink/10 bg-paper/90 text-ink shadow-md backdrop-blur-sm transition-all duration-200 hover:bg-paper hover:shadow-lg ${
        visible ? "opacity-100 translate-y-0" : "pointer-events-none opacity-0 translate-y-2"
      }`}
    >
      <ArrowUpIcon className="h-5 w-5" />
    </button>
  );
}
