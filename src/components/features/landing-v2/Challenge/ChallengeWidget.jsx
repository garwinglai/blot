"use client";

import { useState, useEffect } from "react";
import { useCookieBannerUp } from "../../landing/CookieBanner";
import ChallengeCard from "./ChallengeCard";
import ChallengeModal from "./ChallengeModal";

// Floating money-back offer, bottom right.
//
// It does not arrive. It is painted with the page and stays put, on every screen
// size. Three separate things have tried to make it late — a wait on the cookie
// banner, a 9 second fuse, and a hold until a phone reader was past the hero —
// and each one meant the thing that makes someone sign up showed up after they
// had already read the page, as movement in the corner of the eye. The banner
// moved to the other side of the screen and the rest is gone, entrance animation
// included: a thing that is always there has nothing to animate.
//
// What answers the phone-fold problem instead is the CARD's state, not its
// presence. See `defaultExpanded` below: a phone gets the one-line bar, which is
// small enough to share the fold with the hero.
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

  // `defaultExpanded` is a DESKTOP default, and this is the whole of the phone's
  // answer to a fixed card over a single-column hero. Open, the card covers a
  // 250px band for as long as the reader stays on the page; closed it is one
  // line, which the fold can carry. So a phone gets the bar at load and opens it
  // on tap, rather than getting nothing at all until it scrolls.
  //
  // Collapsed after mount rather than in the initial state, so the server and
  // the client render the same tree. The swap is one frame on first paint.
  useEffect(() => {
    if (!defaultExpanded) return;
    if (window.matchMedia("(max-width: 767px)").matches) setIsExpanded(false);
  }, [defaultExpanded]);

  return (
    <>
      {/* One movement, and it answers something the reader did: the mobile lift
          out of the cookie banner's way once consent is answered. */}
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
