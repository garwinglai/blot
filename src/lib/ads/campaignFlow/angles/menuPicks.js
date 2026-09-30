/**
 * The angle menu's concepts, and what one pick from it settles.
 *
 * ⚠️ ONE PICK, NOT TWO. Owner call 2026-09-28: choosing angles and then choosing concepts
 * under them meant reading two menus and typing twice, and live both were
 * handed back to Blot. The menu now carries two opening lines under every angle, so the
 * owner picks ads, and the angles are simply the ones those ads argue. Pure.
 */
import { deriveAdCapacity } from "./adCapacity";
import { blotConceptPicks, currentConcepts, CONCEPT_ID } from "../concepts/conceptsRecord";
import { currentAngleOptions } from "./anglePickRecord";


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

/** A v2 concept's whole-ad fields (creative/v2), carried onto the record untouched; {} on the old road. */
const v2Fields = (c) => (c?.design ? { design: c.design, draft: c.draft || null } : {});

/**
 * Every option's concepts, flat and numbered 1, 2, 3 in the menu's own order (owner call
 * 2026-09-29: plain numbers, not "1a, 2b"). The ids are what the owner sees and taps, so they
 * stay the ids the build reads, whichever angles end up chosen.
 */
export function menuConcepts(options) {
  let n = 0;
  return (options || []).flatMap((option, i) => (option?.concepts || []).map((c) => ({
    angle: option.label, hook: c.hook, idea: c.idea, tags: c.tags || null, id: String(++n), angle_index: i, ...v2Fields(c),
  })));
}

/**
 * Blot's own pick: the top angles the budget can test, then the strongest line of each in
 * turn until the ads are spent. The options are already in Blot's order of preference.
 *
 * `slots` is how many the picker asks for when the owner's own ads already fill some of the
 * budget (creativePlan): then only the missing ones are picked, one angle each.
 */
export function defaultPicks(concepts, research, optionCount, slots = null) {
  const n = Number.isInteger(slots) && slots > 0 ? slots : adCount(research, optionCount);
  const angles = Math.min(angleCount(research, optionCount), n);
  const pool = (concepts || []).filter((c) => c.angle_index < Math.max(angles, 1));
  return blotConceptPicks(pool, n);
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

/**
 * The picker's two ways forward. Owner call 2026-09-29: "Generate N ads" goes straight to
 * the build with every picture Blot's; the sentence beside it records the picks and asks
 * about pictures first. Both are sent as text the server matches without a model
 * (readPickReply), in the same shape the chat components write (PickPanel/latestPick).
 */
export const GENERATE_VERB = "Generate";
export const USE_VERB = "Use";
export const PICTURES_LINE = "I have pictures in mind for these.";
/** The picker's "Generate more": five more concepts added under the ones already up. */
export const MORE_IDEAS_TEXT = "Show me 5 more angles";

const normalizeLine = (t) => String(t || "").trim().toLowerCase();
const OWN_COUNT = /\b\d+\s+ideas?\s+of\s+my\s+own\b/g;
const FILLER = /\b(generate|use|run|and|plus|with|please|my|own|ideas?|of|these|go|pick)\b/g;

/**
 * A picker reply, read without a model: the ids kept, their own ideas (one per "- " line),
 * and whether they want to talk pictures first. Null when the reply says anything else, which
 * then goes to the model as an ordinary message. Pure.
 *
 * "Run 1 and 3" (or an older "Run 1a and 2b") is the picker's older reply and still means
 * "ask about pictures".
 */
export function readPickReply(text, concepts) {
  const lines = String(text || "").split("\n").map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return null;
  const pictures = lines.some((l) => normalizeLine(l).startsWith(normalizeLine(PICTURES_LINE).slice(0, 26)));
  const ideas = lines.filter((l) => l.startsWith("- ")).map((l) => l.slice(2).trim()).filter(Boolean);
  const head = lines.filter((l) => !l.startsWith("- ") && !normalizeLine(l).startsWith(normalizeLine(PICTURES_LINE).slice(0, 26))).join(" ");
  const said = normalizeLine(head).replace(/[.!:]+$/, "");
  const verb = said.split(/\s+/)[0];
  if (![GENERATE_VERB, USE_VERB, PICK_VERB].map(normalizeLine).includes(verb)) return null;

  // "2 ideas of my own" is a count, not concept 2, so it goes before the ids are read.
  const picked = said.replace(OWN_COUNT, "");
  const ids = picked.match(CONCEPT_ID) || [];
  const rest = picked.replace(CONCEPT_ID, "").replace(FILLER, "").replace(/[\s,;:+.&]/g, "");
  if (rest.length || (!ids.length && !ideas.length)) return null;
  const known = new Set((concepts || []).map((c) => c.id));
  if (!ids.every((id) => known.has(id))) return null;
  return { ids: [...new Set(ids)], ideas, pictures: pictures || verb === normalizeLine(PICK_VERB) };
}

/**
 * An idea the owner typed into the picker, as a concept. Only their words are known: the
 * build writes its angle, hook and tags (see ownerIdeasSchema), because inventing them here
 * would put words in the owner's mouth before they have seen them.
 */
export const ideaConcepts = (ideas) => (ideas || []).map((idea, i) => ({
  id: `o${i + 1}`, angle: null, hook: null, idea: idea.slice(0, 300), tags: null, angle_index: 99, from_owner: true, needs_writing: true,
}));

/**
 * The menu with more concepts added, ids unchanged for everything already up. Returns
 * { options, concepts } or { unknown } naming angle labels that are on neither list. Pure.
 */
export function appendToMenu({ options = [], concepts = [], newAngles = [], newConcepts = [] }) {
  const merged = [...options, ...newAngles.filter((a) => !options.some((o) => normalizeLine(o.label) === normalizeLine(a.label)))];
  const indexOf = (label) => merged.findIndex((o) => normalizeLine(o.label) === normalizeLine(label));
  const unknown = [...new Set(newConcepts.map((c) => c.angle).filter((a) => indexOf(a) < 0))];
  if (unknown.length) return { unknown };
  // New ones number on from the highest id up, so every id already on screen stays put.
  let n = Math.max(0, ...concepts.map((c) => Number.parseInt(c.id, 10)).filter(Number.isFinite));
  const added = newConcepts.map((c) => {
    const i = indexOf(c.angle);
    return { angle: merged[i].label, hook: c.hook, idea: c.idea, tags: c.tags || null, id: String(++n), angle_index: i, ...v2Fields(c) };
  });
  return { options: merged, concepts: [...concepts, ...added], added };
}
