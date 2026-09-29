/**
 * The checklist Blot is waiting on, read off the conversation. Pure.
 *
 * A choice step ends its message with ```blot-pick (see lib/ads/campaignFlow/prompt/
 * pickBlock). While that message is the last one in the thread, the composer turns into a
 * picker for it. Once anything follows it, even a question, the thread has moved on and the
 * composer is a composer again.
 */
const FENCE = /```blot-pick\n([\s\S]*?)\n```/;

/** The block's data, or null when there is none or it is not whole yet. */
export function parsePick(content) {
  const raw = String(content || "").match(FENCE)?.[1];
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    const groups = Array.isArray(data?.groups) ? data.groups.filter((g) => g?.items?.length) : [];
    if (!groups.length) return null;
    return {
      groups,
      picked: Array.isArray(data.picked) ? data.picked : [],
      max: Number.isInteger(data.max) && data.max > 0 ? data.max : null,
      verb: String(data.verb || "Run"),
    };
  } catch {
    return null;
  }
}

/** { messageId, ...pick } for the last message when it is Blot's and holds a picker. */
export function latestPick(messages) {
  const last = (messages || []).at(-1);
  if (last?.role !== "assistant") return null;
  const pick = parsePick(last.content);
  return pick ? { messageId: last.id, ...pick } : null;
}

/** Every id, in the order the picker lists them, so a reply reads in that order too. */
export const orderedIds = (groups) => groups.flatMap((g) => g.items.map((i) => i.id));

/** What the picker sends: "Run 1a, 2b and 3a". The server matches it without a model. */
export function pickReply(verb, ids) {
  const list = ids.length > 1 ? `${ids.slice(0, -1).join(", ")} and ${ids.at(-1)}` : ids[0];
  return `${verb} ${list}`;
}
