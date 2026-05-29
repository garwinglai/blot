import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";

/**
 * Truncate copy at Meta's documented display threshold for a field so the
 * preview shows what the audience actually sees before "See more" / "more".
 *
 * Char thresholds (not the preview's own line wrapping) are the rule:
 * Meta's real cutoff is line-based at device width and can't be reproduced
 * in a scaled mockup, so we match the published display_max numbers
 * (primary_text 125, headline 40, description 27) from metaLimits.js — the
 * single source of truth. We back up to the previous word boundary so a
 * word isn't chopped mid-character, matching Meta's word-wrapped cutoff.
 *
 * Returns { text, truncated }: `truncated` lets the caller decide whether
 * to render the affordance ("… See more" on feed, "… more" on stories/reels).
 */
export function truncateForDisplay(field, text) {
  const max = META_LIMITS[field]?.display_max ?? Infinity;
  const full = text || "";
  if (full.length <= max) return { text: full, truncated: false };

  let visible = full.slice(0, max);
  // Cutting mid-word? back up to the last whitespace within the limit.
  const cutMidWord = /\S/.test(full[max]) && /\S/.test(full[max - 1] || "");
  if (cutMidWord) {
    const lastWs = visible.search(/\s\S*$/);
    if (lastWs > 0) visible = visible.slice(0, lastWs);
  }
  visible = visible.replace(/\s+$/, "");
  return { text: visible, truncated: true };
}
