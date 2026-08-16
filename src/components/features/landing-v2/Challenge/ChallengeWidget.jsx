"use client";

import { useState } from "react";
import { useCookieBannerUp } from "../../landing/CookieBanner";
import ChallengeCard from "./ChallengeCard";
import ChallengeModal from "./ChallengeModal";

// Floating money-back offer, bottom right.
//
// It does not arrive. It is painted with the page, closed, and stays put. It
// used to wait on the cookie banner and then slide up on a 9 second fuse, so the
// one thing on the page that makes someone sign up showed up after they had read
// the page, as movement in the corner of the eye. The banner moved to the other
// side of the screen, the fuse is gone, and the entrance animation with it — a
// thing that is always there has nothing to animate.
//
// `defaultExpanded` for the landing page, where the offer IS the pitch and a
// closed bar asks for a click before it says anything. In the app it stays a bar
// until asked, because there it sits over work someone came here to do.
//
// `dodgeCookieBanner` for the one surface that renders a cookie banner. On a
// phone the banner spans the full width, so the card rides above it and drops
// back when consent is answered; on desktop the banner is bottom left and
// nothing has to move.
//
// `onOpenPlans` turns this into the in-app version: the details modal's CTA and
// a button on the card both go to billing instead of signup. `onDismiss` adds
// the close control the app needs — see ChallengeDock, which owns both.
export default function ChallengeWidget({
  onOpenSignup,
  onOpenPlans,
  onDismiss,
  expiresAt,
  defaultExpanded = false,
  dodgeCookieBanner = false,
}) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const bannerUp = useCookieBannerUp() && dodgeCookieBanner;

  return (
    <>
      {/* The only movement here is the mobile lift out of the cookie banner's
          way, which is a response to something the reader did. */}
      <div
        className={`fixed right-6 z-40 flex justify-end transition-[bottom] duration-300 ease-out motion-reduce:transition-none ${
          bannerUp ? "bottom-[11.5rem] md:bottom-6" : "bottom-6"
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
      </div>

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
