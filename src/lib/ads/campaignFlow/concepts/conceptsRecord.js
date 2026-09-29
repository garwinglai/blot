/**
 * The concepts put up for the chosen angles, and the ones the owner kept. One concept is one ad.
 *
 * Ids are assigned here, never by the model: the angle's position in the owner's choice and
 * a letter within it (1a, 1b, 2a), so "1a" means the same concept to the owner, to the tab
 * and to the build. Versioned like the angle menu, and a new set reopens the choice.
 * Scoped to one product, like every other campaign record.
 */
import { mergeConversationKey } from "../mergeConversationKey";

export const CAMPAIGN_CONCEPTS_KEY = "campaign_concepts";
export const CONCEPTS_RECORD_VERSION = 1;
const KEEP_VERSIONS = 5;

/** The tab that hands the pick back. Matched, never interpreted (see creativesRecord). */
export const BLOT_PICKS_CONCEPTS_TEXT = "Have Blot pick";

const normalize = (text) => String(text || "").trim().toLowerCase().replace(/[.!,]+$/, "");
const letter = (i) => String.fromCharCode(97 + i);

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
  const seen = new Map();
  const numbered = concepts.map((c) => {
    const at = order.indexOf(normalize(c.angle));
    const k = seen.get(at) || 0;
    seen.set(at, k + 1);
    return { ...c, id: `${at + 1}${letter(k)}`, angle_index: at };
  });
  return { concepts: numbered.sort((a, b) => a.angle_index - b.angle_index || a.id.localeCompare(b.id)) };
}

/**
 * The ids named in a reply that is only a pick ("1a and 2b", "1a, 2c", the picker's "Run 1a
 * and 2b"), or null when the reply says anything else. A sentence goes to the model; a list
 * of ids never needs one.
 */
export function idsOnlyReply(text, concepts) {
  const said = normalize(text);
  const ids = said.match(/\b\d+[a-z]\b/g) || [];
  const rest = said.replace(/\b\d+[a-z]\b/g, "").replace(/\b(and|&|plus|with|please|go|let's|lets|use|pick|run)\b/g, "").replace(/[\s,;+]/g, "");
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
