"use client";

/**
 * Relative cost indicator for a model — three "$" where the first `tier` are lit
 * and the rest dimmed (like a price level). Tier is relative, not exact dollars:
 * it's a quick "how expensive is this one vs the others" cue while comparing
 * models in the dropdown.
 *
 * @param {1|2|3} tier
 */
export default function PriceTier({ tier = 1, className = "" }) {
  const t = Math.max(1, Math.min(3, tier));
  return (
    <span
      className={`font-mono text-[10px] tracking-tight tabular-nums ${className}`}
      title={`Relative cost: ${"$".repeat(t)} of $$$`}
      aria-label={`Relative cost ${t} of 3`}
    >
      <span className="text-cream/80">{"$".repeat(t)}</span>
      <span className="text-slate/30">{"$".repeat(3 - t)}</span>
    </span>
  );
}
