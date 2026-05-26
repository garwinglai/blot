/**
 * Meta ad copy length constraints — single source of truth.
 *
 * Two thresholds matter for every field:
 *   - display_max: text gets truncated on the feed past this point ("...
 *     See more" / "…"). Copy past this is wasted — users almost never
 *     expand. Used by the prompt as the SOFT target and by the editor's
 *     char counter to flag the yellow zone.
 *   - api_max: Meta rejects the ad if the field is over this. Used as
 *     the zod hard cap (max()) so generation never produces unshippable
 *     copy.
 *
 * Sources:
 *   Meta Ads Manager character recommendations + Marketing API limits as
 *   documented at developers.facebook.com/docs/marketing-api/. Numbers
 *   verified against actual placement rendering on iOS feed/stories/reels
 *   as of 2026-05.
 *
 * Why centralized: schema (zod max), prompt (soft target language),
 * validator (char-count warnings), field UI (counter), and preview UI
 * (truncation rendering) all read from one place. Update once on a Meta
 * platform change instead of hunting through five files.
 */

export const META_LIMITS = {
  // Primary text = Meta `bodies[]`. Display threshold is the "See more"
  // cutoff on feed. API cap is documented at 2200 chars across most
  // placements.
  primary_text: {
    display_max: 125,
    api_max: 2200,
  },
  // Second body slot used for caption-style short bodies. Same field type
  // in Meta (bodies[1]), but we cap tighter because the whole point of
  // this slot is a punchy caption — anything over ~125 chars defeats the
  // purpose of having a "short" variant.
  primary_text_short: {
    display_max: 80,
    api_max: 125,
  },
  // Headline = Meta `titles[]`. Mobile feed truncates around 40 chars;
  // desktop a bit more. API cap isn't publicly documented as a hard
  // number but 255 is the conservative safe limit.
  headline: {
    display_max: 40,
    api_max: 255,
  },
  // Description = Meta `descriptions[]`. Truncates extremely aggressively
  // on most placements (27 chars on link ads). API cap ~200.
  description: {
    display_max: 27,
    api_max: 200,
  },
};

/**
 * Tells the UI which zone a string falls into for a given field.
 * Returns one of: 'green' (under display threshold), 'yellow' (over
 * display but under api), 'red' (over api — should never happen, schema
 * rejects first). Field UI uses this for the char counter color.
 */
export function lengthZone(field, text) {
  const limits = META_LIMITS[field];
  if (!limits) return "green";
  const len = (text || "").length;
  if (len > limits.api_max) return "red";
  if (len > limits.display_max) return "yellow";
  return "green";
}
