/**
 * Build a faithful edit instruction for nano-banana from the user's ask.
 *
 * Pure function — no IO, fully unit-testable. The discipline (see
 * BLOT-IMAGE-STUDIO-BUILD.md §3): carry the user's intent verbatim, add ONLY
 * the constraint that keeps an edit an edit — change just what was asked, leave
 * everything else identical. Do NOT invent scenes, props, or story; that turns
 * the result into something the user didn't picture.
 *
 * The model handles short in-image text well, so quoted text in the user's
 * instruction is passed straight through (quoting it verbatim is the caller's /
 * LLM's job, and is what makes it render accurately).
 *
 * @param {string} userInstruction — the edit the user asked for
 * @returns {string} the instruction to send to the edit model
 */
export function buildEditInstruction(userInstruction) {
  const ask = (userInstruction || "").trim();
  if (!ask) return "";
  return (
    `Apply only this change to the provided image and keep everything else ` +
    `exactly the same (same subject, framing, lighting, and colors except where ` +
    `the change requires otherwise): ${ask}`
  );
}
