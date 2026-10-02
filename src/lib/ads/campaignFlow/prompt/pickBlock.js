/**
 * The picker a choice step hands the chat: ```blot-pick holding the concepts, the ones Blot
 * would run already checked, and how many the budget reads.
 *
 * ⚠️ THE COMPOSER BECOMES THE PICKER. Owner call 2026-09-28: reading a list and typing
 * "1a, 2b, 3a" back was the slow half of the step. The chat input reads this block off the
 * latest message and turns into a checklist (components/features/chat/PickPanel), and what
 * it sends is matched by the server without a model (readPickReply).
 *
 * ⚠️ ONE FLAT LIST, AND TWO WAYS ON. Owner call 2026-09-29: the owner sees concepts only, not
 * angles over them. "Generate N ads" builds at once; the sentence beside it asks about
 * pictures first; "Generate more" adds five; and they can type ideas of their own into the
 * list. The words those send travel in the block, so the client never spells a reply the
 * server does not match.
 *
 * `max` is a count to show, never a cap: going over is the owner's call and the picker
 * says what it costs (feedback_no_hard_blocks). Pure.
 */
import { fence, clean } from "./docFormat";
import { PICK_VERB, GENERATE_VERB, USE_VERB, PICTURES_LINE, MORE_IDEAS_TEXT } from "../angles/menuPicks";
import { isV2 } from "@/lib/ads/creative/v2/flag";
import { tagWords } from "@/lib/ads/creative/creativeTags";

/**
 * One row. A v2 ad (creative/v2) is picked as a whole ad, so the row carries its copy and what the
 * picture is under its line, and a picture with no words leads with its headline instead.
 */
function item(c) {
  if (!isV2(c)) return { id: c.id, text: c.hook };
  const picture = `${tagWords(c.design.format)}: ${c.design.picture}`;
  // The owner is choosing whole ads, so the copy that runs with it is shown too (owner call 2026-09-30).
  // The primary text's first line: what shows before "See more", and all a row has room for.
  const firstLine = String(c.draft?.primary_text || "").split(/\n+/)[0].trim();
  const copy = [c.hook ? c.draft?.headline : null, firstLine].filter(Boolean).join(" · ");
  return {
    id: c.id,
    text: c.hook || c.draft?.headline || c.design.picture,
    ...(copy && { copy }),
    detail: picture.length > 180 ? `${picture.slice(0, 177)}...` : picture,
  };
}

function groups(concepts, flat) {
  if (flat) return [{ label: "", items: concepts.map(item) }];
  const byAngle = new Map();
  for (const c of concepts) {
    if (!byAngle.has(c.angle_index)) byAngle.set(c.angle_index, { label: clean(c.angle), items: [] });
    byAngle.get(c.angle_index).items.push(item(c));
  }
  return [...byAngle.keys()].sort((a, b) => a - b).map((k) => byAngle.get(k));
}

export function pickBlock({ concepts = [], picked = [], max = null, flat = false } = {}) {
  if (!concepts.length) return "";
  return fence("pick", {
    groups: groups(concepts, flat),
    picked: picked.map((c) => c.id),
    max: Number.isInteger(max) && max > 0 ? max : null,
    verb: flat ? GENERATE_VERB : PICK_VERB,
    ...(flat && {
      title: "Select angles to test",
      pictures: { verb: USE_VERB, line: PICTURES_LINE },
      more: MORE_IDEAS_TEXT,
      ideas: true,
    }),
  });
}
