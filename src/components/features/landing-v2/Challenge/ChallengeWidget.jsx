"use client";

import { useState, useEffect } from "react";
import ChallengeCard from "./ChallengeCard";
import ChallengeModal from "./ChallengeModal";

// Floating money-back offer, bottom right.
//
// It does not arrive. It is painted with the page and stays put, on every screen
// size. Three separate things have tried to make it late — a wait on the cookie
// banner, a 9 second fuse, and a hold until a phone reader was past the hero —
// and each one meant the thing that makes someone sign up showed up after they
// had already read the page, as movement in the corner of the eye. All three are
// gone, entrance animation included: a thing that is always there has nothing to
// animate, and with the cookie banner deleted it has nothing to dodge either.
//
// What answers the phone-fold problem instead is the CARD's state, not its
// presence. See `defaultExpanded` below: a phone gets the one-line bar, which is
// small enough to share the fold with the hero.
//
// `defaultExpanded` for the landing page, where the offer IS the pitch and a
// closed bar asks for a click before it says anything. In the app it stays a bar
// until asked, because there it sits over work someone came here to do.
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
}) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const [isModalOpen, setIsModalOpen] = useState(false);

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
      <div className="fixed bottom-6 right-6 z-40 flex justify-end">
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
