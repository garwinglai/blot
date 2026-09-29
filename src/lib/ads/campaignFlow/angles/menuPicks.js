/**
 * The angle menu's concepts, and what one pick from it settles.
 *
 * ⚠️ ONE PICK, NOT TWO. Owner call 2026-09-28: choosing angles and then choosing concepts
 * under them meant reading two menus and typing twice ("1a, 2b, 3a"), and live both were
 * handed back to Blot. The menu now carries two opening lines under every angle, so the
 * owner picks ads, and the angles are simply the ones those ads argue. Pure.
 */
import { deriveAdCapacity } from "./adCapacity";
import { blotConceptPicks, currentConcepts } from "../concepts/conceptsRecord";
import { currentAngleOptions } from "./anglePickRecord";

const letter = (i) => String.fromCharCode(97 + i);

/**
 * How many angles this budget is worth testing.
 *
 * The ad ceiling is the honest cap: an angle needs at least one ad, so more angles than
 * ads cannot be run. Never less than one, and never more than what was put up.
 */
export function angleCount(research, optionCount) {
  const max = deriveAdCapacity(research)?.max_ads;
  const capped = Number.isInteger(max) && max > 0 ? max : 2;
  return Math.max(1, Math.min(capped, optionCount || 1));
}

/** How many ads the budget reads cleanly, never fewer than the angles it tests. */
export function adCount(research, optionCount) {
  const max = deriveAdCapacity(research)?.max_ads;
  const angles = angleCount(research, optionCount);
  return Math.max(Number.isInteger(max) && max > 0 ? max : angles, angles);
}

/**
 * Every option's concepts, flat and numbered by the menu's own order: option 2's second
 * line is "2b". The ids are what the owner sees and taps, so they stay the ids the build
 * reads, whichever angles end up chosen.
 */
export function menuConcepts(options) {
  return (options || []).flatMap((option, i) => (option?.concepts || []).map((c, k) => ({
    angle: option.label, hook: c.hook, idea: c.idea, id: `${i + 1}${letter(k)}`, angle_index: i,
  })));
}

/**
 * Blot's own pick: the top angles the budget can test, then the strongest line of each in
 * turn until the ads are spent. The options are already in Blot's order of preference.
 */
export function defaultPicks(concepts, research, optionCount) {
  const angles = angleCount(research, optionCount);
  const pool = (concepts || []).filter((c) => c.angle_index < angles);
  return blotConceptPicks(pool, adCount(research, optionCount));
}

/**
 * The concepts put up WITH the current menu, or [] for a menu that had none (one put up
 * before menus carried concepts). They are written in the same call as the options, so a
 * concepts version older than the menu belongs to something else.
 */
export function conceptsOnMenu(anglePick, conceptsRecord) {
  const up = currentConcepts(conceptsRecord);
  const menuAt = currentAngleOptions(anglePick)?.at;
  if (!up?.concepts?.length || !menuAt || !(String(up.at) >= String(menuAt))) return [];
  return up.concepts;
}

/** The options the chosen concepts argue, in the menu's order. */
export function anglesOf(chosen, options) {
  const used = new Set((chosen || []).map((c) => c.angle_index));
  return (options || []).filter((_, i) => used.has(i));
}

/** What the picker sends. The words around the ids are ones `idsOnlyReply` passes over. */
export const PICK_VERB = "Run";
export const pickReply = (ids) => `${PICK_VERB} ${ids.length > 1 ? `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}` : ids[0]}`;
