/**
 * The checks that sent Blot's work back, kept on the conversation.
 *
 * A rejected propose_ad_angles or propose_strategy costs a full Opus rewrite (30-60s on the
 * longest turns in the product), and the reasons only ever lived in a tool result that dies
 * with the turn. So nobody could tell a check catching a real problem from one that only
 * adds a rewrite. The last few land here, readable after the run.
 *
 * Best-effort: a failed write costs the trace, never the turn.
 */
import { mergeConversationKey } from "./mergeConversationKey";

export const CHECK_REJECTIONS_KEY = "check_rejections";
const KEEP = 30;
const MAX_CHARS = 400;

export async function recordCheckRejection({ supabase, userId, conversationId, conversation, tool, errors, nowIso = new Date().toISOString() }) {
  const list = (errors || []).map((e) => String(e).slice(0, MAX_CHARS));
  if (!list.length) return;
  console.warn(`[${tool}] sent back:`, list);
  await mergeConversationKey({
    supabase, userId, conversationId, conversation, key: CHECK_REJECTIONS_KEY,
    mutate: (existing) => ({ entries: [...(existing?.entries || []), { tool, at: nowIso, errors: list }].slice(-KEEP) }),
  }).catch(() => {});
}
