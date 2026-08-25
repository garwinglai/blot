/**
 * Phase 4E.3 deterministic multi-action detection.
 *
 * The LLM often sequences multi-action requests across turns ("I'll pause
 * first, then scale"). Prompt prose alone isn't reliable. Regex-detect the
 * verbs in the user message; if 2+ distinct action verbs appear, return a
 * structured [MULTI_ACTION_DETECTED] directive the model treats more
 * literally than free-text guidance.
 *
 * This used to cite a `disable_parallel_tool_use: false` in the stream layer as
 * the other half. That key never reached the wire (snake_case against the
 * provider's camelCase option, silently stripped) and has been removed — parallel
 * tool use is the provider default anyway, so the intent held by accident.
 */

const ACTION_VERBS_RE = /\b(pause|stop|turn\s*off|kill|resume|unpause|restart|turn\s*on|scale|increase|decrease|bump|raise|lower|duplicate|clone|copy|archive|revert)\b/gi;

const VERB_TO_ACTION = {
  "pause": "pause", "stop": "pause", "turn off": "pause", "kill": "pause",
  "resume": "resume", "unpause": "resume", "restart": "resume", "turn on": "resume",
  "scale": "scale", "increase": "scale", "decrease": "scale", "bump": "scale",
  "raise": "scale", "lower": "scale",
  "duplicate": "duplicate", "clone": "duplicate", "copy": "duplicate",
  "archive": "archive",
  "revert": "revert",
};

/**
 * @param {string} content - The user's message.
 * @returns {string} The directive to append, or "" when ≤1 distinct action verbs are found.
 */
export function buildMultiActionDirective(content) {
  if (!content || typeof content !== "string") return "";
  const matches = (content.match(ACTION_VERBS_RE) || []).map((v) => v.toLowerCase().replace(/\s+/g, " "));
  const detected = [...new Set(matches.map((v) => VERB_TO_ACTION[v] || v).filter(Boolean))];
  if (detected.length < 2) return "";
  return `\n\n[MULTI_ACTION_DETECTED: ${detected.join(", ")}]\nThe user's message names ${detected.length} distinct actions. Your FIRST response MUST include a tool call for EACH action in this same turn. Do NOT sequence them across turns ("I'll pause first, then..." is wrong). Tools don't block each other — a paused campaign can be budget-changed in the same turn, a resumed campaign can be duplicated. The user gets one confirm step with per-row approve/deny.`;
}
