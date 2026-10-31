/**
 * The "TODAY" anchor, re-exported so existing `from voice` imports keep working. It lives in the
 * shared date util so it can render in the user's timezone (the server is UTC in prod).
 *
 * ⚠️ BLOT'S VOICE MOVED (step 2 of the one-agent simplification, 2026-10-31). The voice, tool policy,
 * behavior and format blocks that lived here (~30k characters of rules) are replaced by one
 * principles prompt, BLOT_PROMPT in lib/ai/agents/blot/blotPrompt.js. Rules only one tool needs now
 * sit on that tool's description. voicePrimitives.js (the code-level text helpers) is unrelated.
 */
export { buildTodayLine } from "@/lib/utils/dateFormat";
