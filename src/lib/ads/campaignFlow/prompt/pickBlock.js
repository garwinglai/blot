/**
 * The picker a choice step hands the chat: ```blot-pick holding the concepts grouped by
 * angle, the ones Blot would run already checked, and how many the budget reads.
 *
 * ⚠️ THE COMPOSER BECOMES THE PICKER. Owner call 2026-09-28: reading a list and typing
 * "1a, 2b, 3a" back was the slow half of the step. The chat input reads this block off the
 * latest message and turns into a checklist (components/features/chat/PickPanel), and what
 * it sends is `pickReply`, which the server matches without a model (idsOnlyReply).
 *
 * `max` is a count to show, never a cap: going over is the owner's call and the picker
 * says what it costs (feedback_no_hard_blocks). Pure.
 */
import { fence, clean } from "./docFormat";
import { PICK_VERB } from "../angles/menuPicks";

function groups(concepts) {
  const byAngle = new Map();
  for (const c of concepts) {
    if (!byAngle.has(c.angle_index)) byAngle.set(c.angle_index, { label: clean(c.angle), items: [] });
    byAngle.get(c.angle_index).items.push({ id: c.id, text: c.hook });
  }
  return [...byAngle.keys()].sort((a, b) => a - b).map((k) => byAngle.get(k));
}

export function pickBlock({ concepts = [], picked = [], max = null } = {}) {
  if (!concepts.length) return "";
  return fence("pick", {
    groups: groups(concepts),
    picked: picked.map((c) => c.id),
    max: Number.isInteger(max) && max > 0 ? max : null,
    verb: PICK_VERB,
  });
}
