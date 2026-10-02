/**
 * What a website scan writes over the brand kit, with the owner's locks taken out.
 * Pure, so persistBrandKit's two callers and its tests all read one answer.
 *
 * A locked field is left off the update entirely, so the column keeps whatever
 * the owner saved. See lib/brand/lockedFields for the lock shape.
 */
import { cleanValueProps } from "@/lib/brand/whatYouSell";
import { isLocked, mergeLockedValueProps, normalizeLocks } from "@/lib/brand/lockedFields";

const BUSINESS_FIELDS = ["business_name", "industry", "business_description", "target_audience"];

/** The scan's business_profiles columns, minus any the owner locked. */
export function businessUpdateFromScan(analysis = {}, locks) {
  const update = {};
  for (const field of BUSINESS_FIELDS) {
    if (!isLocked(locks, field)) update[field] = analysis[field] || null;
  }
  return update;
}

/**
 * The scan's branding columns, minus any the owner locked. `record` is the
 * current branding row, read for its value_props so locked items survive.
 */
export function brandingUpdateFromScan(analysis = {}, record = {}, rawLocks) {
  const locks = normalizeLocks(rawLocks);
  const open = (field) => !isLocked(locks, field);
  const update = {};

  if (open("brand_colors") && Array.isArray(analysis.colors) && analysis.colors.length) {
    update.brand_colors = {
      primary: analysis.colors[0] ? [{ hex: analysis.colors[0] }] : [null],
      secondary: analysis.colors[1] ? [{ hex: analysis.colors[1] }] : [null],
      // ⚠️ THE COLOUR THE BRAND'S OWN PAGES SIT ON, and it used to be thrown
      // away. The analyser keeps neutrals out of PRIMARY/SECONDARY, which is
      // right, since they are not accents. Without this a white site with two
      // accent colours was recorded as a brand that IS those two colours, and
      // every generated ad was painted edge to edge in them (blot.dev, 2026-08-19).
      ...(analysis.ground_color ? { neutral: [{ hex: analysis.ground_color }] } : {}),
    };
  }
  if (open("typography_styles") && analysis.typography_hints?.length) {
    update.typography_styles = ["styles", ...analysis.typography_hints];
  }
  if (open("brand_voice") && analysis.voice && Object.keys(analysis.voice).length) {
    update.brand_voice = Object.values(analysis.voice);
  }
  // Clamped like an owner's edit, so the "What you sell" tab never opens on
  // more than it lets anyone save. Locked items stay, first.
  if (open("value_props") && analysis.value_props?.length) {
    const hasItemLocks = locks.value_props.length > 0;
    update.value_props = hasItemLocks
      ? mergeLockedValueProps(record?.value_props, analysis.value_props, locks)
      : cleanValueProps(analysis.value_props);
  }
  // ⚠️ WORDS TO AVOID ARE THE OWNER'S TO SAY, NEVER A SCAN'S (owner call 2026-10-01). The scan used
  // to guess them "from tone", and every ad holding one was then refused: a hard block on a guess.
  return update;
}
