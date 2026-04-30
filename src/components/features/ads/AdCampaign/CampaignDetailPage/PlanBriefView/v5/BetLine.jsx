"use client";

// Renders hypothesis.bet — one short LLM-generated line per master Section 16
// (cosmetic call site #1). Multi-paragraph copy is an anti-pattern per
// CLAUDE.md design philosophy + master Section 26.
export default function BetLine({ bet }) {
  if (!bet || typeof bet !== "string") return null;
  const trimmed = bet.trim();
  if (!trimmed) return null;
  return (
    <p className="text-[14px] text-ink/85 leading-relaxed italic">
      {trimmed}
    </p>
  );
}
