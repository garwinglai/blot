"use client";

import BlobbyHeader from "./BlobbyHeader";

/**
 * Blottie beside the greeting rather than above it, so the header is one short
 * band across the top and the checklist below it stays the tallest thing on
 * the screen.
 *
 * Aligned to the bottom: BlobbyHeader reserves layout height above Blottie for
 * the blob trail, so centering would push the greeting up against the blobs
 * instead of the character.
 */
export default function WelcomeIntro({ userName, className = "" }) {
  const firstName = userName?.split(" ")[0] || "there";

  return (
    <div className={`flex items-end gap-4 text-left ${className}`}>
      <BlobbyHeader reserveTrailSpace trailSteps={2} className="mb-0 shrink-0" />
      <div className="min-w-0 pb-1">
        <h1 className="text-2xl font-light text-ink mb-1">
          Hey {firstName}, I'm Blot.
        </h1>
        <p className="text-slate text-sm leading-relaxed">
          Your AI Advertising Copilot. Tell me what you need, and I got you.
        </p>
      </div>
    </div>
  );
}
