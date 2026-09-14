"use client";

import { ThinkingIndicator } from "@/components/features/chat";
import { useTutorial } from "@/contexts/TutorialContext";

/**
 * "Blot is about to say something", under the last message.
 *
 * Picking a suggestion or pressing Complete writes a real message row after a
 * round trip and the dock's flight. This fills that gap so the press does not
 * read as missed.
 *
 * It uses the same ThinkingIndicator as every real turn, because what is coming
 * is Blot speaking in the chat.
 *
 * ⚠️ It renders below the messages (ActiveView's `coda`), never in the
 * transcript. The transcript draws above every message, far from where the row
 * will land.
 */
export default function TutorialSayingRow() {
  const { saying } = useTutorial();
  if (!saying) return null;
  return (
    <div className="py-3">
      {/* No `cycling`: this is a second or two, and a phrase that changes once
          mid-wait reads as a glitch rather than as progress. */}
      <ThinkingIndicator step="Writing" />
    </div>
  );
}
