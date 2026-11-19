/**
 * The quick summary as a lead and bullets: the verdict's first sentence says where the campaign
 * stands, and every sentence after it becomes one bullet. Deterministic, so the stored headline
 * (also read by the campaigns list, notifications and chat) never changes shape.
 *
 * Splits only where a sentence ends and a new one starts with a capital, a number or a dollar
 * sign, so "1.7s" and "$345.47" stay whole.
 */
const SENTENCE_END = /(?<=[.!?])\s+(?=[A-Z$0-9"“])/;

export function splitSummary(text) {
  const sentences = String(text || "").trim().split(SENTENCE_END).map((s) => s.trim()).filter(Boolean);
  if (!sentences.length) return { lead: "", points: [] };
  return { lead: sentences[0], points: sentences.slice(1) };
}
