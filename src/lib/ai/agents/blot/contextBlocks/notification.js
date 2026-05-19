/**
 * [NOTIFICATION] context block.
 *
 * Injected when the user opened chat from a notification (campaign-recommend,
 * revert-scale, etc.). The agent is directed to call the matching tool
 * immediately instead of paraphrasing the notification.
 *
 * Mirrors the buildNotificationToolDirective logic from the existing route
 * handler so behavior is preserved when the unified agent takes over.
 */

const TOOL_FOR_ACTION = {
  revert: "recommend_revert_scale",
  scale: "scale_budget",
  pause: "pause_entity",
};

function parseToolDirective(notifType) {
  if (!notifType || typeof notifType !== "string") return null;
  const match = notifType.match(/^recommend_(\w+):(\w+):(.+)$/);
  if (!match) return null;
  const [, action, entity_type, entity_id] = match;
  const toolName = TOOL_FOR_ACTION[action];
  if (!toolName) return null;
  return { toolName, entity_type, entity_id };
}

export function renderNotificationBlock(notificationCtx) {
  if (!notificationCtx) return "";
  const nc =
    typeof notificationCtx === "string"
      ? { title: notificationCtx }
      : notificationCtx;

  const lines = [
    "",
    "",
    "[NOTIFICATION CONTEXT]",
    "The user opened this chat from a notification.",
    `Type: ${nc.type || "unknown"}`,
    `Title: ${nc.title || "(none)"}`,
    `Details: ${nc.body || "None"}`,
    "Respond with specific, actionable advice for this situation. Do not ask what they need help with.",
  ];

  const directive = parseToolDirective(nc.type);
  if (directive) {
    lines.push(
      `ACTION REQUIRED: Call ${directive.toolName} now with entity_type="${directive.entity_type}" and entity_id="${directive.entity_id}". Call the tool BEFORE writing any chat response. The user clicked the notification to review this exact recommendation — the approval card must surface first; your chat reasoning rides alongside the card, not in place of it.`
    );
  }
  return lines.join("\n");
}
