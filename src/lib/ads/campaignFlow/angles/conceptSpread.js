/**
 * Would Meta see these as different ads? The one check on a set of concepts' spread. Pure.
 *
 * ⚠️ OWNER CALL 2026-09-29, ON META'S ANDROMEDA DELIVERY. Meta groups ads that look alike and
 * lets them share one slot, so two concepts with the same picture and different words are one
 * ad to it, and the test the owner thinks they are running is not running. The picture is
 * what decides this, and it is also the tag the generator draws from (techniqueFor), so it is
 * the one thing checked. Everything else about the spread (who each speaks to, the hook, the
 * offer) is Blot's judgement, steered by the brief rather than refused here.
 */
import { PICTURES, tagWords } from "@/lib/ads/creative/creativeTags";

const pictureOf = (c) => c?.tags?.picture || null;

/** Concepts sharing a picture, as [picture, ids] pairs. */
function sharedPictures(concepts) {
  const byPicture = new Map();
  for (const c of concepts) {
    const p = pictureOf(c);
    if (p) byPicture.set(p, [...(byPicture.get(p) || []), c.id]);
  }
  return [...byPicture].filter(([, ids]) => ids.length > 1);
}

/**
 * @param {object[]} concepts - numbered concepts (id, angle_index, tags)
 * @param {object[]} picks - the ones Blot would run
 * @returns {string[]} what to fix, or []
 */
export function checkConceptSpread(concepts, picks = []) {
  const errors = [];
  const byAngle = new Map();
  for (const c of concepts || []) byAngle.set(c.angle_index, [...(byAngle.get(c.angle_index) || []), c]);
  for (const group of byAngle.values()) {
    for (const [picture, ids] of sharedPictures(group)) {
      errors.push(`${ids.join(" and ")} argue the same angle with the same picture (${tagWords(picture)}). Meta treats ads that look alike as one ad, so give each a different picture.`);
    }
  }
  // Blot's own picks are what runs if the owner hands the choice back, so they have to be a
  // real spread. Only while there are enough layouts to go round.
  if (picks.length > 1 && picks.length <= PICTURES.length) {
    for (const [picture, ids] of sharedPictures(picks)) {
      errors.push(`Your recommended picks ${ids.join(" and ")} share a picture (${tagWords(picture)}). Put concepts with different pictures at the top, since those are the ones that run.`);
    }
  }
  return errors;
}

const lineKey = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();

/**
 * New concepts that repeat a line already on the menu, or each other. Dogfood 2026-09-29: the
 * second "Generate more" re-sent five lines the first one had added, word for word, and the
 * owner got 22 rows with 5 repeats. Pure.
 */
export function checkRepeatedLines(onMenu = [], added = []) {
  const seen = new Map((onMenu || []).map((c) => [lineKey(c.hook), c.id]));
  const errors = [];
  for (const c of added || []) {
    const key = lineKey(c.hook);
    if (!key) continue;
    if (seen.has(key)) errors.push(`${c.id} repeats ${seen.get(key)} word for word ("${c.hook}"). Every new concept has to be a line that is not on the menu yet.`);
    else seen.set(key, c.id);
  }
  return errors;
}
