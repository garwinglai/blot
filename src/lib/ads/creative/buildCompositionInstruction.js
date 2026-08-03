/**
 * Build a faithful composition instruction for nano-banana.
 *
 * Pure function — no IO, fully unit-testable. Produces the prompt that combines
 * TWO real images: the subject (a product, object, or person) is placed into a
 * provided background scene. Unlike buildAdInstruction — which builds a scene
 * from text — here BOTH the subject and the scene are real pixels the user gave
 * us, so the discipline is to preserve both and make the subject sit in the
 * scene believably.
 *
 * nano-banana /edit receives the images as an ordered array; the compose_images
 * tool guarantees the order [subject, background], and this instruction refers
 * to them by position ("the first image", "the second image") to match.
 *
 * Three hard rules:
 *  1. Lock the subject's identity — same language as buildAdInstruction, so a
 *     product stays unmistakably itself (shape, colors, materials, label).
 *  2. Preserve the provided background — it is the real environment, not a hint
 *     to reinterpret. Don't redraw or replace it.
 *  3. Integrate structurally — match scale, perspective, and lighting, and add
 *     natural contact shadows so the subject looks physically present, not
 *     pasted on. This is the whole point of "make it fit structurally".
 *
 * The scene comes from the background IMAGE, so prompt is optional: it only
 * carries placement direction ("on the table, centered") when the user gives
 * one. With no prompt, the model places the subject sensibly on its own.
 *
 * @param {Object} args
 * @param {string|null} [args.prompt] — optional placement direction, user's terms
 * @param {string|null} [args.headline] — short in-image text to bake (optional)
 * @returns {string}
 */
export function buildCompositionInstruction({ prompt = null, headline = null } = {}) {
  const placement = (prompt || "").trim();
  const parts = [];

  // Roles by position — the tool passes [subject, background] in this order.
  parts.push(
    "You are given two images. The first image is the subject; the second image " +
    "is the background scene. Place the subject from the first image into the " +
    "background from the second image.",
  );

  // Identity lock on the subject — same discipline as buildAdInstruction: its
  // DESIGN is fixed, its pose is not. Landing convincingly in a real background
  // usually means a different angle or scale than the source photo had.
  parts.push(
    "Keep the subject's design exactly as shown in the first image — same colors, " +
    "materials, pattern, and label. It can be posed and scaled to sit naturally in " +
    "the background. Do not redesign it.",
  );

  // Preserve the provided background — it's the real environment, not a prompt.
  parts.push(
    "Use the second image as the actual background. Keep its scene, structure, " +
    "perspective, and lighting; do not redraw or replace it.",
  );

  // Structural integration — the reason this tool exists.
  parts.push(
    "Integrate the subject so it fits structurally: match its scale and " +
    "perspective to the scene, align it with the background's lighting " +
    "direction, and add natural contact shadows and reflections so it looks " +
    "physically present, not pasted on.",
  );

  // Placement direction from the user, when given. Faithful — no invented props.
  if (placement) {
    parts.push(`Placement: ${placement}. Do not add unrelated subjects or props.`);
  }

  // Optional short in-image text — quoted verbatim so it renders accurately.
  if (headline && headline.trim()) {
    parts.push(`Add the text "${headline.trim()}" in a clear, legible spot that fits the composition.`);
  }

  return parts.join(" ");
}
