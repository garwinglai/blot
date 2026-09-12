/**
 * Meta ad copy length constraints — single source of truth.
 *
 * Two thresholds matter for every field:
 *   - display_max: text gets truncated on the feed past this point ("...
 *     See more" / "…"). Copy past this is wasted — users almost never
 *     expand.
 *   - api_max: Meta rejects the ad if the field is over this.
 *
 * ## ⚠️ display_max IS A HARD CAP NOW, NOT A SOFT TARGET
 *
 * It used to be the soft one, and every layer treated it that way: the zod
 * schema capped at api_max, the prompt asked for "around 200 chars", and the
 * variant gate measured against api_max. So the only length rule that could
 * actually fire was Meta's 2,200-char rejection threshold, seventeen times the
 * point where a human stops reading.
 *
 * What shipped, measured on live plan 6dfaf726: all eight primary texts ran
 * 185-267 chars against a 125-char cut. Every one truncated. Worse, the angle's
 * hook was repeated verbatim as the opening sentence of each body AND burned into
 * the image, so on ad 1 sixty-seven of the visible hundred and twenty-five
 * characters were a sentence the reader was already looking at. The argument sat
 * entirely behind "See more".
 *
 * The owner's instruction was explicit: "we must update to never truncate. So all
 * text generated should fit within the screen showing." api_max stays as the
 * outer bound that keeps an ad shippable; display_max is what generation targets
 * and what the variant gate enforces.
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

/**
 * Does this text survive on screen without a "See more"? The one question the
 * generation path and the variant gate both need to ask, so they ask it here
 * rather than each reaching for a different threshold.
 */
export function fitsOnScreen(field, text) {
  const limits = META_LIMITS[field];
  if (!limits) return true;
  return (text || "").length <= limits.display_max;
}

/**
 * The cap generation is held to. Separate from api_max on purpose: api_max is
 * "Meta will reject this", display_max is "a person will never read this".
 */
export function shippedMax(field) {
  return META_LIMITS[field]?.display_max ?? null;
}
