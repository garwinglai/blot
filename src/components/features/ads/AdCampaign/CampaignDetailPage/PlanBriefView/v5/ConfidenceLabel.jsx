"use client";

// Plain inline confidence label per master Section 20 + Section 26 anti-pattern
// "Don't bury confidence labels in tooltips. Inline plain text only."
// No badges, no icons, no tints beyond a neutral muted color for LOW.

const TONE = {
  high: "text-ink/65",
  moderate: "text-ink/55",
  low: "text-slate/55",
};

const LABEL = {
  high: "HIGH",
  moderate: "MODERATE",
  low: "LOW",
};

export default function ConfidenceLabel({ confidence }) {
  if (!confidence) return null;
  const key = String(confidence).toLowerCase();
  const tone = TONE[key] || TONE.low;
  const label = LABEL[key] || key.toUpperCase();
  return (
    <span className={`text-[10px] uppercase tracking-wide tabular-nums ${tone}`}>
      {label}
    </span>
  );
}
