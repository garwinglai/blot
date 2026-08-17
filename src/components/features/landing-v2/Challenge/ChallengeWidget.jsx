"use client";

import { useState } from "react";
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
// `defaultExpanded` for the landing page, where the offer IS the pitch and a
// closed bar asks for a click before it says anything. In the app it stays a bar
// until asked, because there it sits over work someone came here to do.
//
// ⚠️ IT OPENS EXPANDED ON EVERY SCREEN SIZE, PHONES INCLUDED, and once open it
// stays open until the reader closes it. There was an effect here that collapsed
// it on phones one frame after mount, so the offer that is supposed to be the
// pitch arrived as a one-line bar and then appeared to shut itself. Anything
// that closes this card without a tap is the same bug wearing a new hat — a
// reader who did not ask for it to close reads it as the page taking the offer
// away.
//
// The cost is real and accepted: open, the card covers a band of the bottom
// right for as long as the reader stays. On a phone that overlaps the hero.
// The offer is worth the overlap; that is the trade this line is making.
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

  // No effect here on purpose. `isExpanded` starts at `defaultExpanded` and only
  // ever changes through onToggle below — which is to say, only when a person
  // taps it.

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
