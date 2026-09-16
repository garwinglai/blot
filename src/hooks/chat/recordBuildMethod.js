/**
 * Save which side of the build-method card the owner picked, when the pick sends no turn.
 *
 * "You build the campaign" only opens the builder. Without this the chat keeps the card's
 * asked_at and no choice, reads as Blot building a new campaign, and so treats the draft the
 * owner makes next as reference instead of the campaign they are working on with Blot.
 *
 * Fire and forget: a failed save leaves the chat where it was, never blocks the builder.
 *
 * @param {string|null} conversationId
 * @param {"manual"|"blot"} buildMethod
 */
export function recordBuildMethod(conversationId, buildMethod) {
  if (!conversationId) return;
  fetch(`/api/conversations/${conversationId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ buildMethod }),
  }).catch(() => {});
}
