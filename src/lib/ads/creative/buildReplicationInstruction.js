/**
 * Build a faithful ad-replication instruction for nano-banana.
 *
 * Pure function — no IO, fully unit-testable. Recreates the STYLE of a reference
 * ad (composition, framing, lighting, color mood, energy) while featuring the
 * user's OWN elements — their product, their headshot — in place of whatever the
 * reference showed.
 *
 * Image-to-image with an ordered array: the reference is ALWAYS the first image
 * (style source only); the user's elements follow in order, each identity-locked.
 * This instruction refers to images by position to match what the replicate_ad
 * tool passes: [reference, element_1, element_2, ...].
 *
 * Three hard rules:
 *  1. Imitate the reference's LOOK, never its content. Do not reproduce its text,
 *     logos, brand marks, or the specific product/person it shows — that's both
 *     the point (feature the user's own things) and an IP-safety line. "Inspired
 *     by", not "cloned".
 *  2. Lock each element's identity. A product stays unmistakably itself (shape,
 *     colors, materials, label) — same discipline as buildAdInstruction. A person
 *     keeps their face, hair, skin tone, and likeness unchanged.
 *  3. Faithful, not inflated. Carry the reference's mood and the user's direction;
 *     invent no extra subjects, props, or story.
 *
 * @param {Object} args
 * @param {Array<{role?: ('product'|'person'|'object'|null), note?: string|null}>} [args.elements]
 *        one entry per ELEMENT image (i.e. excluding the reference), in order.
 *        role drives the identity-lock language; note carries an optional hint.
 * @param {string|null} [args.prompt] — optional direction in the user's terms
 *        ("make it sunnier", "keep the product front and center")
 * @param {string|null} [args.headline] — short in-image text to bake (optional)
 * @returns {string}
 */

const MAX_NOTE_CHARS = 200;

// Element images start at position 2 (the reference is image 1), so element i
// (0-indexed) is the (i + 2)-th image. Words read cleaner than "image 2".
const ORDINALS = ["second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

function ordinalFor(elementIndex) {
  return ORDINALS[elementIndex] || `image ${elementIndex + 2}`;
}

function lockFor(ordinal, role, note) {
  const where = ordinal.startsWith("image") ? `The ${ordinal}` : `The ${ordinal} image`;
  const hint = note ? ` (${note.trim().slice(0, MAX_NOTE_CHARS)})` : "";
  if (role === "person") {
    return (
      `${where} is a person${hint} — feature this exact person. Keep their face, ` +
      "hair, skin tone, and likeness unchanged; do not alter their identity."
    );
  }
  // product / object / unspecified all get the product-style identity lock.
  // Design is locked, POSE is not — matching a reference ad's composition often
  // needs the product at a different angle or in a different state than the
  // catalog photo, and locking proportions blocks exactly that.
  const kind = role === "object" ? "an object" : "a product";
  return (
    `${where} is ${kind}${hint} — keep its design exactly as shown: same colors, ` +
    "materials, pattern, and label. It can be posed however the composition needs. " +
    "Do not redesign it."
  );
}

export function buildReplicationInstruction({ elements = [], prompt = null, headline = null } = {}) {
  const list = Array.isArray(elements) ? elements : [];
  const parts = [];

  const total = list.length + 1; // +1 for the reference image
  parts.push(
    `You are given ${total} image(s). The first image is a reference ad — imitate ` +
    "its overall look: composition, framing, camera angle, lighting, color mood, " +
    "and energy. Do NOT copy its text, logos, brand marks, or the specific " +
    "product or person it shows.",
  );

  // Identity lock per element, by position.
  list.forEach((el, i) => {
    parts.push(lockFor(ordinalFor(i), el?.role || null, el?.note || null));
  });

  // The synthesis line — recreate the style, feature the user's elements.
  parts.push(
    "Build a new advertising image that recreates the reference's style but " +
    "features the provided element(s) instead of whatever the reference showed.",
  );

  // Optional direction from the user. Faithful — no invented props.
  const direction = (prompt || "").trim();
  if (direction) {
    parts.push(`Direction: ${direction}. Do not add unrelated subjects or props.`);
  }

  // Optional short in-image text — quoted verbatim so it renders accurately.
  if (headline && headline.trim()) {
    parts.push(`Add the text "${headline.trim()}" in a clear, legible spot that fits the composition.`);
  }

  return parts.join(" ");
}
