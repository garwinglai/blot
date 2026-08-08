"use client";

import { useState, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import Link from "next/link";

export const CONSENT_KEY = "blot-cookie-consent";
// Fired the moment consent is answered. Anything else that wants the bottom
// right corner (the money-back challenge widget) waits for this rather than
// stacking on top of the banner.
export const CONSENT_EVENT = "blot-cookie-consent-set";

export default function CookieBanner() {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const consent = localStorage.getItem(CONSENT_KEY);
    if (!consent) {
      // Small delay for smoother page load
      const timer = setTimeout(() => setIsVisible(true), 1000);
      return () => clearTimeout(timer);
    }
  }, []);

  const answer = (choice) => {
    localStorage.setItem(CONSENT_KEY, choice);
    setIsVisible(false);
    window.dispatchEvent(new Event(CONSENT_EVENT));
  };

  const handleAccept = () => answer("accepted");
  const handleDecline = () => answer("declined");

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          initial={{ y: 100, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 100, opacity: 0 }}
          transition={{ type: "spring", damping: 25, stiffness: 200 }}
          className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:max-w-md z-50"
        >
          <div className="bg-coal text-cream p-4 rounded-lg shadow-lg border border-slate/20">
            <p className="text-sm leading-relaxed">
              We use cookies to improve your experience. By continuing, you agree to our{" "}
              <Link href="/privacy" className="underline hover:text-cream/80">
                Privacy Policy
              </Link>
              .
            </p>

            <div className="flex gap-3 mt-4">
              <button
                onClick={handleDecline}
                className="flex-1 px-4 py-2 text-sm border border-cream/30 rounded hover:bg-paper/10 transition-colors"
              >
                Decline
              </button>
              <button
                onClick={handleAccept}
                className="flex-1 px-4 py-2 text-sm bg-paper text-ink rounded hover:bg-paper/90 transition-colors font-medium"
              >
                Accept
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
