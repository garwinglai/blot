"use client";

import { useState, useEffect, useRef } from "react";

const PROMPTS = [
  "How can I grow this campaign?",
  "Try @Hero Image for CTR tips",
  "Is my cost per result good?",
  "Ask about @Top Ad Set and scaling",
  "How do I improve my CTR?",
  "How's @Summer Creative performing?",
  "Which ad sets should I scale?",
  "Compare @Ad Set A and @Ad Set B",
  "Why is my frequency so high?",
];

const TYPE_MS = 45;
const PAUSE_AT_END_MS = 500;
const DELETE_MS = 28;
const PAUSE_BETWEEN_MS = 280;

/**
 * Hook that buffers streaming text and reveals it at a smooth,
 * consistent typewriter speed instead of bursty SSE chunks.
 * Returns the portion of rawContent to display.
 */
export function useTypewriterStream(
  rawContent,
  { charsPerTick = 3, tickMs = 20 } = {}
) {
  const [displayedLen, setDisplayedLen] = useState(0);
  const targetRef = useRef(0);
  const active = !!rawContent;

  targetRef.current = active ? rawContent.length : 0;

  useEffect(() => {
    if (!active) {
      setDisplayedLen(0);
      return;
    }

    const id = setInterval(() => {
      setDisplayedLen((prev) => {
        if (prev >= targetRef.current) return prev;
        return Math.min(prev + charsPerTick, targetRef.current);
      });
    }, tickMs);

    return () => clearInterval(id);
  }, [active, charsPerTick, tickMs]);

  if (!active) return "";
  // Always show at least 1 char when active to prevent layout flash
  return rawContent.slice(
    0,
    Math.max(displayedLen, Math.min(1, rawContent.length))
  );
}

export default function TypewriterPrompts() {
  const [promptIndex, setPromptIndex] = useState(0);
  const [visibleLength, setVisibleLength] = useState(0);
  const [phase, setPhase] = useState("typing"); // typing | pause | deleting | between

  const currentPrompt = PROMPTS[promptIndex];

  useEffect(() => {
    if (phase === "typing") {
      if (visibleLength >= currentPrompt.length) {
        const t = setTimeout(() => setPhase("pause"), PAUSE_AT_END_MS);
        return () => clearTimeout(t);
      }
      const t = setTimeout(() => setVisibleLength((n) => n + 1), TYPE_MS);
      return () => clearTimeout(t);
    }

    if (phase === "pause") {
      const t = setTimeout(() => setPhase("deleting"), PAUSE_AT_END_MS);
      return () => clearTimeout(t);
    }

    if (phase === "deleting") {
      if (visibleLength <= 0) {
        setPromptIndex((i) => (i + 1) % PROMPTS.length);
        setPhase("between");
        return undefined;
      }
      const t = setTimeout(() => setVisibleLength((n) => n - 1), DELETE_MS);
      return () => clearTimeout(t);
    }

    if (phase === "between") {
      const t = setTimeout(() => setPhase("typing"), PAUSE_BETWEEN_MS);
      return () => clearTimeout(t);
    }
  }, [phase, visibleLength, currentPrompt.length]);

  const visibleText = currentPrompt.slice(0, visibleLength);
  const parts = parseMentions(visibleText);

  return (
    <span
      className="text-sm leading-normal text-paper/80 font-light truncate"
      aria-live="polite"
      aria-label={`Example: ${visibleText}`}
    >
      {parts}
      <span
        className="inline-block w-0.5 h-3.5 bg-paper/60 ml-0.5 animate-pulse shrink-0 align-middle"
        aria-hidden
      />
    </span>
  );
}

/** Renders visible text with @mentions in grape for dark chat input background */
function parseMentions(text) {
  const mentionRegex = /@(\S+)/g;
  const nodes = [];
  let lastIndex = 0;
  let match;
  while ((match = mentionRegex.exec(text)) !== null) {
    nodes.push(text.slice(lastIndex, match.index));
    nodes.push(
      <span key={match.index} className="text-grape">
        @{match[1]}
      </span>
    );
    lastIndex = match.index + match[0].length;
  }
  nodes.push(text.slice(lastIndex));
  return nodes.length === 1 ? nodes[0] : nodes;
}
