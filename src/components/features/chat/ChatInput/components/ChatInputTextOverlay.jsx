"use client";

import { getLayoutDisplayName } from "@/lib/layout/resolveTemplate";

export default function ChatInputTextOverlay({ value, trigger }) {
  const mentionRegex = /([@\/#~])([^\s]+)(?=\s|$)/g;
  const parts = [];
  let lastIndex = 0;
  let match;

  while ((match = mentionRegex.exec(value)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <span key={`text-${lastIndex}`} className="text-paper">
          {value.slice(lastIndex, match.index)}
        </span>
      );
    }
    // Use raw text (match[0]) so overlay exactly matches textarea - ensures caret alignment.
    // Show friendly name on hover for layout mentions.
    const isLayout = match[1] === "~";
    const title = isLayout ? getLayoutDisplayName(match[2]) || undefined : undefined;
    parts.push(
      <span
        key={`mention-${match.index}`}
        className="nav-glow-text !font-normal"
        title={title}
      >
        {match[0]}
      </span>
    );
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < value.length) {
    const remainingText = value.slice(lastIndex);
    if (trigger && trigger.triggerIndex >= lastIndex) {
      const relativeIndex = trigger.triggerIndex - lastIndex;
      const beforeTrigger = remainingText.slice(0, relativeIndex);
      const triggerChar = remainingText.slice(relativeIndex, relativeIndex + 1);
      const afterTrigger = remainingText.slice(relativeIndex + 1);
      if (beforeTrigger) {
        parts.push(
          <span key="before-active" className="text-paper">{beforeTrigger}</span>
        );
      }
      parts.push(
        <span key="active-trigger" className="mention-trigger-char nav-glow-text font-normal">
          {triggerChar}
        </span>
      );
      if (afterTrigger) {
        parts.push(
          <span key="after-active" className="text-paper">{afterTrigger}</span>
        );
      }
    } else {
      parts.push(
        <span key="remaining" className="text-paper">{remainingText}</span>
      );
    }
  }

  return parts.length > 0 ? <>{parts}</> : <span className="text-paper">{value}</span>;
}
