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
 * Renders just the raw count by default, NOT `<count>/<max>` — a fraction
 * reads like a hard cap when the display threshold (125 / 40 / 27) is only
 * where Meta starts cutting copy off on the feed. A short note appears next
 * to the count, but only once it's relevant, escalating as the copy grows:
 *   - past the truncate threshold → "(truncates at <display_max>)"
 *   - nearing the hard cap        → "(<api_max> max)"
 *   - over the hard cap           → "(over <api_max> max)"
 * "Nearing" is within NEAR_CAP_RATIO of api_max. Color carries the urgency,
 * the note and tooltip explain it.
 *
 * Use:
 *   <FieldShell hint={<CharCounter field="headline" text={value} />}>
 */

// How close to the hard cap counts as "nearing" it — the last 10%.
const NEAR_CAP_RATIO = 0.9;

export default function CharCounter({ field, text }) {
  const limits = META_LIMITS[field];
  if (!limits) return null;

  const len = (text || "").length;
  const zone = lengthZone(field, text || "");

  // At or near the hard cap reads in the loud red — a stronger signal than
  // the apricot truncation note, since this is the wall they can't cross.
  const atCap = zone === "red" || len >= limits.api_max * NEAR_CAP_RATIO;
  const colorClass = atCap
    ? ZONE_CLASS.red
    : zone === "yellow"
    ? ZONE_CLASS.yellow
    : ZONE_CLASS.green;

  const note = atCap
    ? zone === "red"
      ? `(over ${limits.api_max} max)`
      : `(${limits.api_max} max)`
    : zone === "yellow"
    ? `(truncates at ${limits.display_max})`
    : null;

  const title =
    zone === "red"
      ? `Over Meta's hard limit of ${limits.api_max} characters. The ad will be rejected.`
      : zone === "yellow"
      ? `Meta cuts off copy past ${limits.display_max} characters. The rest hides behind "See more".`
      : "Full copy shows on Meta";

  return (
    <span className={`tabular-nums ${colorClass}`} title={title}>
      {len}
      {note && (
        <span className={`ml-1 ${atCap ? "font-medium" : "font-normal opacity-70"}`}>
          {note}
        </span>
      )}
    </span>
  );
}

const ZONE_CLASS = {
  green: "text-slate",
  yellow: "text-apricot",
  red: "text-apricot-deep font-medium",
};
