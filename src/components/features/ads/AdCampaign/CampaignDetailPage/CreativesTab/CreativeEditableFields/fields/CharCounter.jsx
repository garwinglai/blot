"use client";

import { META_LIMITS, lengthZone } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";

/**
 * Char counter rendered in FieldShell's hint slot.
 *
 * Three zones from meta-limits:
 *   green   — under display threshold (no truncation, full copy visible)
 *   yellow  — over display, under API max (Meta truncates with "See more" / "…")
 *   red     — over API max (Meta rejects the ad; schema rejects first, but
 *             the editor can be edited past zod via the input value, so we
 *             still flash red when it happens)
 *
 * Shows `<current>/<display_max>` so the user sees the threshold they
 * should target. Tapping the counter could expand into a longer
 * tooltip later; for now the color + number tells the story.
 *
 * Use:
 *   <FieldShell hint={<CharCounter field="headline" text={value} />}>
 */
export default function CharCounter({ field, text }) {
  const limits = META_LIMITS[field];
  if (!limits) return null;

  const len = (text || "").length;
  const zone = lengthZone(field, text || "");
  const colorClass = ZONE_CLASS[zone] || ZONE_CLASS.green;

  return (
    <span
      className={`tabular-nums ${colorClass}`}
      title={zone === "green"
        ? "Full copy visible on Meta"
        : zone === "yellow"
        ? `Meta will truncate past ${limits.display_max} chars`
        : `Over Meta's hard limit of ${limits.api_max} — ad will be rejected`}
    >
      {len}/{limits.display_max}
    </span>
  );
}

const ZONE_CLASS = {
  green: "text-slate/55",
  yellow: "text-apricot",
  red: "text-red-600 font-medium",
};
