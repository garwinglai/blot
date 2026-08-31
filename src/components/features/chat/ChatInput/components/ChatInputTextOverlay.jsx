"use client";

import { scanMentions } from "../utils/resolveMentions";

/**
 * A block ending in a newline collapses its empty last line to zero height
 * under `white-space: pre-wrap`, but the textarea underneath still counts that
 * line. Without a sentinel the overlay is one row shorter than the textarea the
 * moment you shift-enter onto a fresh line, so it can't scroll as far and the
 * words slide out from under the caret. A zero-width space gives the line body.
 */
const TRAILING_LINE_SENTINEL = "\u200b";

/**
 * Render the textarea contents as styled spans (resolved mentions glow,
 * unresolved mention-like tokens get a muted-apricot dotted underline so the
 * user sees that their `@foo` didn't match anything in the catalog).
 *
 * Active-trigger range — the trigger char + query the user is currently
 * typing — is rendered with its own highlight and NOT flagged as unresolved.
 */
export default function ChatInputTextOverlay({ value, trigger, products, assets }) {
  if (!value) return <span className="text-cream">{value}</span>;

  const triggerStart = trigger?.triggerIndex ?? -1;
  const triggerEnd = triggerStart >= 0 ? triggerStart + 1 + (trigger?.query?.length || 0) : -1;
  const skipRange = triggerStart >= 0 ? [triggerStart, triggerEnd] : undefined;

  const segments = scanMentions(value, { products, assets }, { skipRange });

  const parts = [];

  for (const seg of segments) {
    const slice = value.slice(seg.start, seg.end);
    if (seg.kind === "text") {
      // If the active trigger falls inside this text segment, split it so the
      // trigger char gets the "chip" highlight while the in-progress query
      // stays plain.
      if (skipRange && triggerStart >= seg.start && triggerEnd <= seg.end) {
        renderActiveTrigger(parts, value, seg.start, triggerStart, triggerEnd, seg.end);
      } else {
        parts.push(<span key={`text-${seg.start}`} className="text-cream">{slice}</span>);
      }
    } else if (seg.resolved) {
      parts.push(
        <span key={`mention-${seg.start}`} className="brand-sweep-text-on-dark font-normal">
          {slice}
        </span>
      );
    } else {
      parts.push(
        <span
          key={`unresolved-${seg.start}`}
          className="text-apricot/80 underline decoration-dotted decoration-apricot/60 underline-offset-2 !font-normal"
        >
          {slice}
        </span>
      );
    }
  }

  if (value.endsWith("\n")) {
    parts.push(<span key="trailing-line">{TRAILING_LINE_SENTINEL}</span>);
  }

  return <>{parts}</>;
}

function renderActiveTrigger(parts, value, sliceStart, triggerStart, triggerEnd, sliceEnd) {
  if (triggerStart > sliceStart) {
    parts.push(
      <span key={`before-trigger-${sliceStart}`} className="text-cream">
        {value.slice(sliceStart, triggerStart)}
      </span>
    );
  }
  parts.push(
    <span key={`trigger-${triggerStart}`} className="mention-trigger-char brand-sweep-text-on-dark font-normal">
      {value.slice(triggerStart, triggerStart + 1)}
    </span>
  );
  if (triggerEnd > triggerStart + 1) {
    parts.push(
      <span key={`query-${triggerStart}`} className="text-cream">
        {value.slice(triggerStart + 1, triggerEnd)}
      </span>
    );
  }
  if (sliceEnd > triggerEnd) {
    parts.push(
      <span key={`after-trigger-${triggerEnd}`} className="text-cream">
        {value.slice(triggerEnd, sliceEnd)}
      </span>
    );
  }
}
