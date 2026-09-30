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
      // The flat picker's extras (owner call 2026-09-29). Absent on older menus, which keep
      // the single Run button.
      title: typeof data.title === "string" ? data.title : null,
      pictures: data.pictures?.verb && data.pictures?.line ? { verb: String(data.pictures.verb), line: String(data.pictures.line) } : null,
      more: typeof data.more === "string" ? data.more : null,
      ideas: data.ideas === true,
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

/**
 * The flat picker's reply: the ids kept, then the owner's own ideas one per "- " line, then
 * the pictures line when they chose to talk pictures first. The server reads exactly this
 * shape without a model (readPickReply in lib/ads/campaignFlow/angles/menuPicks).
 */
export function buildPickReply({ verb, ids = [], ideas = [], picturesLine = null }) {
  const head = ids.length ? pickReply(verb, ids) : verb;
  const own = ideas.length ? `${ids.length ? "," : ""} plus ${ideas.length} idea${ideas.length === 1 ? "" : "s"} of my own:` : "";
  return [`${head}${own}`, ...ideas.map((i) => `- ${i}`), picturesLine].filter(Boolean).join("\n");
}
