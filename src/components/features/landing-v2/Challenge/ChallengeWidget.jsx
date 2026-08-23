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
// ⚠️ IT OPENS CLOSED, EVERYWHERE. The bar is the whole offer until someone taps
// it. It used to open expanded on the landing page, and open it covers a band of
// the bottom right for as long as the reader stays — on a phone, the hero. A
// card that plants itself over the page unasked is a popup wearing a corner, and
// the bar already says the offer in one line, so the tap costs the reader
// nothing and the page keeps its own space. Anything that expands this without a
// tap is bringing the popup back.
//
// The other half of that rule still holds: once open it stays open until the
// reader closes it. There was an effect here that collapsed it on phones one
// frame after mount, and a card that appears to shut itself reads as the page
// taking the offer away.
//
// `onOpenPlans` turns this into the in-app version: the details modal's CTA and
// a button on the card both go to billing instead of signup. `onDismiss` adds
// the close control the app needs — see ChallengeDock, which owns both.
export default function ChallengeWidget({
  onOpenSignup,
  onOpenPlans,
  onDismiss,
  expiresAt,
}) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);

  // No effect here on purpose. `isExpanded` starts closed and only ever changes
  // through onToggle below — which is to say, only when a person taps it.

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
