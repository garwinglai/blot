/**
 * A malformed tool call must not be allowed to kill the whole turn.
 *
 * Anthropic validates every `tool_use` block in the request and rejects the
 * request outright if `input` is not an object:
 *
 *     AI_APICallError: messages.9.content.0.tool_use.input: Input should be an object
 *     statusCode=400  isRetryable=false
 *
 * That is a 400 on the REQUEST, so it takes down the entire turn, not just the
 * one bad call. The @ai-sdk/anthropic converter passes `input: part.input`
 * straight through with no check, so whatever the SDK ended up holding for that
 * call is what gets sent. When the model emits arguments the SDK cannot parse
 * into an object, `input` stays as the raw string (or undefined), and every
 * subsequent step of the turn re-sends it and re-fails.
 *
 * Dogfooded 2026-08-13 on a live account: the step right after confirm_ad_scenes
 * produced one of these. build_campaign never ran. Nothing reached campaign_plans.
 * Twenty-three seconds of the owner's time bought a 400 and a false success
 * message. See streamFailure.js for the other half of that bug.
 *
 * This runs on the way OUT, at the last seam before the provider, because that
 * is where the invariant actually lives: "no tool_use leaves here without an
 * object for input." Repairing it earlier (experimental_repairToolCall) only
 * covers the calls the SDK recognises as broken; this covers every path into the
 * request, including history that was reconstructed from somewhere else.
 *
 * Repair before removal. A string that parses to an object is the common case
 * (the arguments were fine, the SDK just never got to parse them) and throwing
 * that away would lose a real call the model meant to make.
 */

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * @param {unknown} input
 * @returns {{ok: true, input: Object} | {ok: false}}
 */
export function repairToolInput(input) {
  if (isPlainObject(input)) return { ok: true, input };
  if (typeof input === "string") {
    const trimmed = input.trim();
    // An empty string is what a no-argument call streams as. `{}` is the honest
    // reading and it is what the API requires.
    if (!trimmed) return { ok: true, input: {} };
    try {
      const parsed = JSON.parse(trimmed);
      if (isPlainObject(parsed)) return { ok: true, input: parsed };
    } catch (_) {
      // Truncated or otherwise invalid JSON. Not recoverable here — guessing at
      // the missing half of a build_campaign payload would be worse than
      // dropping the call and letting the model make it again.
    }
  }
  if (input == null) return { ok: true, input: {} };
  return { ok: false };
}

/**
 * Returns a messages array safe to send, plus what had to be dropped.
 *
 * Dropping a tool-call also drops its tool-result: Anthropic requires the pair,
 * and a tool_result with no matching tool_use is its own 400.
 *
 * @param {Array<Object>} messages — AI SDK ModelMessage[]
 * @returns {{messages: Array<Object>, repaired: string[], dropped: string[]}}
 *          repaired/dropped are tool names, for logging.
 */
export function sanitizeOutgoingMessages(messages) {
  if (!Array.isArray(messages)) return { messages, repaired: [], dropped: [] };

  const repaired = [];
  const dropped = [];
  const droppedCallIds = new Set();

  // Pass 1 — repair or drop tool calls.
  const firstPass = messages.map((msg) => {
    if (msg?.role !== "assistant" || !Array.isArray(msg.content)) return msg;
    let changed = false;
    const content = [];
    for (const part of msg.content) {
      if (part?.type !== "tool-call") {
        content.push(part);
        continue;
      }
      const result = repairToolInput(part.input);
      if (!result.ok) {
        droppedCallIds.add(part.toolCallId);
        dropped.push(part.toolName || "unknown");
        changed = true;
        continue;
      }
      if (result.input !== part.input) {
        repaired.push(part.toolName || "unknown");
        changed = true;
        content.push({ ...part, input: result.input });
        continue;
      }
      content.push(part);
    }
    return changed ? { ...msg, content } : msg;
  });

  if (droppedCallIds.size === 0) return { messages: firstPass, repaired, dropped };

  // Pass 2 — drop the orphaned results, then any message left with no content.
  const secondPass = [];
  for (const msg of firstPass) {
    if (!Array.isArray(msg?.content)) {
      secondPass.push(msg);
      continue;
    }
    const content = msg.content.filter(
      (part) => !(part?.type === "tool-result" && droppedCallIds.has(part.toolCallId)),
    );
    if (content.length === 0) continue;
    secondPass.push(content.length === msg.content.length ? msg : { ...msg, content });
  }

  return { messages: secondPass, repaired, dropped };
}
