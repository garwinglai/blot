/**
 * Build a faithful ad-generation instruction for nano-banana.
 *
 * Pure function — no IO, fully unit-testable. Produces the prompt that turns a
 * product image into an ad: the product stays locked (image-to-image preserves
 * its real pixels), the model builds the scene the user asked for around it.
 *
 * Two hard rules, both learned the hard way (see the
 * creative_few_shot_category_contamination pitfall + BLOT-IMAGE-STUDIO-BUILD §3):
 *
 *  1. ZERO few-shot / example scenes. Nothing baked in for the model to copy
 *     verbatim — that's what made a whisker-jar get pee-pad copy. The only
 *     scene description comes from the user's own prompt.
 *  2. Ground on the REAL product. Title + description (when available) tell the
 *     model what the thing IS, so it composes a fitting scene — but the IMAGE
 *     is the source of truth for how it LOOKS, and identity is asserted hard.
 *
 * Two modes, because the two callers hand in different KINDS of text:
 *
 *  - "faithful" (default) — `prompt` is a SCENE somebody asked for (the chat
 *    path: the user's own words). Carry it exactly; never invent extra subjects,
 *    props, or story on top of what they said.
 *  - "direct" — `prompt` is a strategic BRIEF, not a scene (the campaign path:
 *    what the ad must sell + how to stage it, from angleDirection). There is no
 *    scene to be faithful to, so the model is told to design one. Forbidding
 *    invention here is what produced flat, literal ads: a brief with nothing to
 *    elaborate on renders as an inventory.
 *
 * Faithful, not inflated: carry the user's scene request; never invent extra
 * subjects, props, or story.
 *
 * One product or several: pass one grounding entry per product image. With more
 * than one, the identity lock pluralizes ("keep each product exactly as shown")
 * and the model is told to feature them together — e.g. "both products in a
 * cabin". The image(s) stay the source of truth for how each product LOOKS.
 *
 * @param {Object} args
 * @param {string} args.prompt — the user's ad/scene request
 * @param {Array<{title?: string|null, description?: string|null}>} [args.products]
 *        one entry per product image (grounding optional per entry); length sets
 *        singular vs plural phrasing
 * @param {string|null} [args.headline] — short in-image text to bake (optional)
 * @param {"faithful"|"direct"} [args.mode] — how to treat `prompt` (see above)
 * @returns {string}
 */

export function buildAdInstruction({ prompt, products = [], headline = null, mode = "faithful" }) {
  const scene = (prompt || "").trim();
  if (!scene) return "";

  const count = Math.max(products.length, 1);
  const parts = [];

  // Identity lock comes first — the product(s) must stay unmistakably themselves.
  //
  // IDENTITY, not presentation. This used to say "same shape… and proportions",
  // which forbids the thing that makes an ad an ad: a pad half-out of a washing
  // drum is draped and foreshortened, nothing like its flat catalog proportions.
  // Locking that made every generation a packshot on a new background. What must
  // not change is what the product IS — its design, colors, materials, pattern,
  // branding. How it sits in the frame is the scene's business.
  const posing = (subject) =>
    `${subject} can be posed however the scene needs — any angle, folded or ` +
    "draped, held, in use, or partly out of view.";
  if (count > 1) {
    parts.push(
      `Create an advertising image that places the ${count} products shown in the ` +
      "provided images together into a new scene. Keep each product's design exactly " +
      `as shown — same colors, materials, pattern, and label. ${posing("They")} ` +
      "Do not redesign, merge, or leave out any of them.",
    );
  } else {
    parts.push(
      "Create an advertising image that places the product shown in the provided " +
      "image into a new scene. Keep the product's design exactly as shown — same " +
      `colors, materials, pattern, and label. ${posing("It")} Do not redesign it.`,
    );
  }

  // Grounding: WHAT the product is, so the scene fits the object. The title, and
  // only the title.
  //
  // The catalog description used to ride along here (up to 500 chars). It is
  // marketing copy, and an image model draws what it reads: "absorbs and locks
  // odor" isn't drawable, and "leak-proof core" invites a cutaway diagram. It was
  // also redundant — the model is looking at the product photo and its identity
  // is locked to it, so the picture already carries everything about how the
  // thing LOOKS. The description still does its real work in the copy track.
  const ground = products.map((p) => p?.title?.trim()).filter(Boolean);
  if (ground.length) parts.push(ground.map((t) => `Product: ${t}.`).join(" "));

  // The creative direction — the ONLY one, and never a baked-in example.
  if (mode === "direct") {
    // A brief, not a scene: what's in the frame, then one line handing the rest
    // over. Kept this short on purpose — every extra sentence here is another
    // thing the image model renders literally instead of designing around.
    parts.push(scene);
    parts.push("Fill in the rest of the shot.");
  } else {
    parts.push(`Scene: ${scene}. Build only this; do not add unrelated subjects or props.`);
  }

  // Optional short in-image text — quoted verbatim so it renders accurately.
  if (headline && headline.trim()) {
    parts.push(`Add the text "${headline.trim()}" in a clear, legible spot that fits the composition.`);
  }

  return parts.join(" ");
}
