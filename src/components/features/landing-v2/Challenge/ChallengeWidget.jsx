"use client";

import { useEffect, useState } from "react";
import { motion } from "motion/react";
import { CONSENT_KEY, CONSENT_EVENT } from "../../landing/CookieBanner";
import ChallengeCard from "./ChallengeCard";
import ChallengeModal from "./ChallengeModal";

const REVEAL_AFTER_CONSENT_MS = 700;
const REVEAL_ANYWAY_MS = 9000;

// Floating money-back offer, bottom right. Collapsed to a one-line bar by
// default and opened on click, so it holds the corner without taking it over.
//
// On the landing page the cookie banner owns that corner first, so the bar waits
// for it to be answered and then takes the spot. Plenty of people never answer a
// cookie bar though, and the offer is the reason they'd sign up, so it appears
// anyway on a longer fuse and sits above the banner until it clears.
//
// `waitForConsent={false}` for surfaces with no cookie banner (onboarding and
// the app), where waiting would just delay the offer for no reason.
//
// `onOpenPlans` turns this into the in-app version: the details modal's CTA and
// a button on the card both go to billing instead of signup. `onDismiss` adds
// the close control the app needs — see ChallengeDock, which owns both.
export default function ChallengeWidget({
  onOpenSignup,
  onOpenPlans,
  onDismiss,
  expiresAt,
  waitForConsent = true,
}) {
  const [isVisible, setIsVisible] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [bannerUp, setBannerUp] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    const answered = !waitForConsent || !!localStorage.getItem(CONSENT_KEY);
    setBannerUp(!answered);

    const reveal = () => setIsVisible(true);

    let onConsentTimer;
    const onConsent = () => {
      setBannerUp(false);
      onConsentTimer = setTimeout(reveal, REVEAL_AFTER_CONSENT_MS);
    };

    const fallbackTimer = setTimeout(
      reveal,
      answered ? REVEAL_AFTER_CONSENT_MS : REVEAL_ANYWAY_MS
    );
    if (waitForConsent) window.addEventListener(CONSENT_EVENT, onConsent);

    return () => {
      clearTimeout(fallbackTimer);
      clearTimeout(onConsentTimer);
      window.removeEventListener(CONSENT_EVENT, onConsent);
    };
  }, [waitForConsent]);

  if (!isVisible) return null;

  return (
    <>
      {/* Slides up into place rather than fading, so the offer never appears as
          a ghost mid-page. */}
      <motion.div
        initial={{ y: 120 }}
        animate={{ y: 0 }}
        transition={{ type: "spring", damping: 28, stiffness: 210 }}
        className={`fixed right-6 z-40 flex justify-end transition-[bottom] duration-300 ease-out motion-reduce:transition-none ${
          bannerUp ? "bottom-[11.5rem] md:bottom-[10.5rem]" : "bottom-6"
        }`}
      >
        <ChallengeCard
          isExpanded={isExpanded}
          onToggle={() => setIsExpanded((open) => !open)}
          onDetails={() => setIsModalOpen(true)}
          onDismiss={onDismiss}
          onOpenPlans={onOpenPlans}
          expiresAt={expiresAt}
        />
      </motion.div>

      {/* Whichever action this surface has. Signup on the landing page, the plans
          in the app, and no footer at all where neither applies. */}
      <ChallengeModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onOpenSignup={onOpenSignup}
        onOpenPlans={onOpenPlans}
      />
    </>
  );
}
