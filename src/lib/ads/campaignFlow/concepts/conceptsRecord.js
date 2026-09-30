/**
 * The concepts put up for the chosen angles, and the ones the owner kept. One concept is one ad.
 *
 * Ids are assigned here, never by the model: plain numbers in the order the owner reads them
 * (1, 2, 3), so "2" means the same concept to the owner, to the picker and to the build. Owner
 * call 2026-09-29: plain numbers, not "1a, 2b". Older records carry the lettered ids and still
 * read, since both shapes are accepted wherever an id is parsed (CONCEPT_ID). Versioned like the angle menu, and a new set reopens the choice.
 * Scoped to one product, like every other campaign record.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_CONCEPTS_KEY = "campaign_concepts";
export const CONCEPTS_RECORD_VERSION = 1;
const KEEP_VERSIONS = 5;

/** The tab that hands the pick back. Matched, never interpreted (see creativesRecord). */
export const BLOT_PICKS_CONCEPTS_TEXT = "Have Blot pick";

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");
/** A concept id as the owner types it: "3", or the older "1a". */
export const CONCEPT_ID = /\b\d+[a-z]?\b/g;

/** Concepts in the order they are read and built: by angle, then by number ("10" after "9"). */
export const conceptOrder = (a, b) => (a.angle_index ?? 0) - (b.angle_index ?? 0) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true });

export const saidBlotPicksConcepts = (text) => normalize(text) === normalize(BLOT_PICKS_CONCEPTS_TEXT);

export function readConceptsRecord(conversation, { productId } = {}) {
  const record = conversation?.metadata?.[CAMPAIGN_CONCEPTS_KEY];
  if (!record || record.version !== CONCEPTS_RECORD_VERSION) return null;
  if (productId && record.product_id !== productId) return null;
  return record;
}

export function currentConcepts(record) {
  if (!record?.versions?.length) return null;
  return record.versions.find((v) => v.n === record.current) || record.versions.at(-1);
}

/** Chosen from THIS version: a new set reopens the choice. */
export const conceptsSettled = (record) =>
  Boolean(record?.chosen_at && record.chosen_version === record.current && record.chosen?.length);

/** The concepts to build, one ad each, or [] while nothing is settled. */
export const chosenConcepts = (record) => (conceptsSettled(record) ? record.chosen : []);

/**
 * Number the concepts by the chosen angles' order. Returns { concepts } with ids, or
 * { unknown } naming the angles that were never chosen. Pure.
 */
export function numberConcepts(concepts, chosenAngleLabels) {
  const order = chosenAngleLabels.map(normalize);
  const unknown = [...new Set(concepts.map((c) => c.angle).filter((a) => !order.includes(normalize(a))))];
  if (unknown.length) return { unknown };
  const placed = concepts
    .map((c, k) => ({ ...c, angle_index: order.indexOf(normalize(c.angle)), _k: k }))
    .sort((a, b) => a.angle_index - b.angle_index || a._k - b._k);
  return { concepts: placed.map(({ _k, ...c }, i) => ({ ...c, id: String(i + 1) })) };
}

/**
 * The ids named in a reply that is only a pick ("1 and 3", the picker's "Run 1 and 3", or an
 * older "1a and 2b"), or null when the reply says anything else. A sentence goes to the model; a list
 * of ids never needs one.
 */
export function idsOnlyReply(text, concepts) {
  const said = normalize(text);
  const ids = said.match(CONCEPT_ID) || [];
  const rest = said.replace(CONCEPT_ID, "").replace(/\b(and|&|plus|with|please|go|let's|lets|use|pick|run)\b/g, "").replace(/[\s,;+]/g, "");
  if (!ids.length || rest.length) return null;
  const known = new Set((concepts || []).map((c) => c.id));
  return ids.every((id) => known.has(id)) ? [...new Set(ids)] : null;
}

/**
 * What the tab picks: up to `n` concepts, the strongest of each angle first, taken in turn
 * across the angles so every chosen angle is tested. Pure.
 */
export function blotConceptPicks(concepts, n) {
  const byAngle = new Map();
  for (const c of concepts || []) byAngle.set(c.angle_index, [...(byAngle.get(c.angle_index) || []), c]);
  const queues = [...byAngle.keys()].sort((a, b) => a - b).map((k) => [...byAngle.get(k)]);
  const picked = [];
  while (picked.length < n && queues.some((q) => q.length)) {
    for (const q of queues) if (q.length && picked.length < n) picked.push(q.shift());
  }
  return picked;
}

export async function persistConcepts({
  supabase, userId, conversationId, conversation, productId, concepts, heard = null, changeSummary = null, nowIso,
}) {
  const at = nowIso || new Date().toISOString();
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_CONCEPTS_KEY,
    mutate: (existing) => {
      const prior = existing?.version === CONCEPTS_RECORD_VERSION && existing.product_id === productId ? existing : null;
      const n = (prior?.current || 0) + 1;
      return {
        version: CONCEPTS_RECORD_VERSION,
        product_id: productId,
        current: n,
        versions: [...(prior?.versions || []), { n, at, concepts, heard, change_summary: changeSummary }].slice(-KEEP_VERSIONS),
        chosen_at: null,
        chosen_version: null,
        chosen: [],
        chosen_by: null,
        owner_said: null,
      };
    },
  });
}

/** The concepts to build, settled. `chosenBy` says whether the owner picked or handed it back. */
export async function markConceptsChosen({
  supabase, userId, conversationId, conversation, chosen, chosenBy = "owner", ownerSaid = null, nowIso,
}) {
  if (!chosen?.length) return { persisted: false, skipped: "nothing_chosen" };
  return mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CAMPAIGN_CONCEPTS_KEY,
    mutate: (existing) => (existing?.version === CONCEPTS_RECORD_VERSION && existing.current
      ? { ...existing, chosen_at: nowIso || new Date().toISOString(), chosen_version: existing.current, chosen, chosen_by: chosenBy, owner_said: ownerSaid || null }
      : null),
  });
}
