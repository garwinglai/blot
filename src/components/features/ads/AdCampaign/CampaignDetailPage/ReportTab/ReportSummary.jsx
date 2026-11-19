"use client";

import { splitSummary } from "@/lib/ads/report/splitSummary";

// Catch the money: dollar, percent and multiple figures carry weight so the eye lands on them.
const NUM_SPLIT = /(\$[\d,]+(?:\.\d+)?|\d+(?:\.\d+)?%|\d+(?:\.\d+)?x)/g;
const isNum = (s) => /^(?:\$[\d,]+(?:\.\d+)?|\d+(?:\.\d+)?%|\d+(?:\.\d+)?x)$/.test(s);
function withHighlights(text) {
  return text.split(NUM_SPLIT).map((part, i) => (isNum(part) ? <strong key={i} className="font-semibold text-ink">{part}</strong> : part));
}

/**
 * The verdict as one short lead line, a bullet per point, then what to do next (the Next line).
 *
 * ⚠️ IT WAS ONE 20px SEMIBOLD PARAGRAPH, and a five-sentence verdict at that size read as a wall
 * (owner, 2026-11-19). The lead keeps a step of weight over the bullets, and that is the only
 * emphasis besides the numbers.
 */
export default function ReportSummary({ text, next = null }) {
  const { lead, points } = splitSummary(text);
  return (
    <div className="max-w-[62ch]">
      <p className="text-[15.5px] font-medium leading-relaxed text-ink">{withHighlights(lead)}</p>
      {points.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {points.map((p, i) => (
            <li key={i} className="flex gap-2.5 text-[14px] leading-relaxed text-ink/80">
              <span className="mt-[0.6em] h-1 w-1 shrink-0 rounded-full bg-slate/60" aria-hidden="true" />
              <span>{withHighlights(p)}</span>
            </li>
          ))}
        </ul>
      )}
      {/* The stance for the whole campaign. The cards in Recommendations carry the moves. */}
      {next && (
        <p className="mt-3.5 border-t border-ink/10 pt-3 text-[14px] leading-relaxed text-ink">
          <span className="font-semibold">What to do next: </span>
          {withHighlights(next)}
        </p>
      )}
    </div>
  );
}
