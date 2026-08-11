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
 * @param {{id: string, render: (headline: string) => string}|null} [args.layout]
 *        where that text SITS — one entry from adLayouts.js, rotated on ad_index
 *        by the caller. Applies in "direct" mode only, and only when a headline
 *        exists; otherwise the instruction is unchanged from before.
 * @param {string[]} [args.callouts] — up to 2 short benefit labels from the
 *        cohort brief pass. Only the layouts with room for them render them; the
 *        rest ignore them, so a layout is never chosen based on their presence.
 * @param {"faithful"|"direct"} [args.mode] — how to treat `prompt` (see above)
 * @param {{industry?: string|null, audience?: string|null}|null} [args.business]
 *        who the product is FOR — the signal that keeps a pet brand's ad from
 *        being staged with a human (and vice versa)
 * @returns {string}
 */

// Long enough to carry what the product IS (a real description leads with that
// — "a designer focused pet pee pad" is 30 chars), short enough to cut the
// claims tail an image model would try to render.
const MAX_DESCRIPTION_CHARS = 150;

// The audience line answers ONE question: who is in the frame. Its head noun
// phrase carries that ("Design-obsessed pet parents"); everything after the
// first clause is positioning prose ("...willing to invest in premium,
// well-designed accessories") that an image model would try to render. So cut at
// the first clause boundary and cap hard.
const MAX_AUDIENCE_CHARS = 60;

export function audienceHead(audience) {
  const raw = typeof audience === "string" ? audience.trim() : "";
  if (!raw) return "";
  const head = raw.split(/\b(?:who|that|which)\b|[,.;:]/)[0].trim();
  const picked = head || raw;
  if (picked.length <= MAX_AUDIENCE_CHARS) return picked;
  const cut = picked.slice(0, MAX_AUDIENCE_CHARS);
  return cut.slice(0, cut.lastIndexOf(" ")).trim() || cut.trim();
}

export function buildAdInstruction({ prompt, products = [], headline = null, mode = "faithful", business = null, layout = null, callouts = [] }) {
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

  // Grounding: WHAT the product is, so the scene fits the object.
  //
  // The description is NOT decoration and must not be dropped. A title and a
  // photo are often not enough to say what the thing is FOR: "Ellie Pad" plus a
  // striped mat reads as a baby changing pad, and the model duly generated a
  // crying baby for a dog brand. The description said "a designer focused pet
  // pee pad" — the word "pet" was the whole fix.
  //
  // It is CAPPED instead, because the tail of a long description is marketing
  // claims ("locks odor", "30-day guarantee") that an image model tries to draw.
  // What it IS leads; what it PROMISES trails. Keep the head, drop the tail.
  const ground = [];
  for (const p of products) {
    const title = p?.title?.trim();
    const description = p?.description?.trim();
    if (title) {
      ground.push(`Product: ${title}.`);
      if (description) ground.push(`${description.slice(0, MAX_DESCRIPTION_CHARS)}.`);
    } else if (description) {
      ground.push(`${description.slice(0, MAX_DESCRIPTION_CHARS)}.`);
    }
  }
  if (ground.length) parts.push(ground.join(" "));

  // WHO the product is for. This is the signal a title, a photo, and even a
  // description can miss: "Ellie Pad" + a striped mat read as a baby changing
  // pad and the model generated a crying BABY for a dog brand. A drink is for
  // humans or for pets; a bed is for a person or an animal; nothing in the
  // pixels says which. The business category does, in two words, and it does it
  // for EVERY product — unlike a description, which only helps when whoever
  // wrote it happened to name the category.
  const industry = typeof business?.industry === "string" ? business.industry.trim() : "";
  const audience = audienceHead(business?.audience);
  const who = [];
  if (industry) who.push(`Category: ${industry}.`);
  if (audience) who.push(`Who it's for: ${audience}.`);
  if (who.length) parts.push(who.join(" "));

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
  //
  // With a `layout` (see adLayouts.js) the text gets a NAMED position instead of
  // "somewhere legible". That difference is what separates an ad from a catalog
  // photo: told only to add a string, the model returns a lovely lifestyle shot
  // with the words tucked in; told "a solid banner across the top holding the
  // headline", it returns a designed ad. Layout is campaign-path only — in
  // faithful mode the user described the shot themselves, and imposing chrome on
  // top would override what they asked for.
  const text = headline && headline.trim() ? headline.trim() : "";
  if (text && layout && mode === "direct") {
    const labels = (Array.isArray(callouts) ? callouts : [])
      .map((c) => (typeof c === "string" ? c.trim() : ""))
      .filter(Boolean)
      .slice(0, 2);
    parts.push(layout.render({ headline: text, callouts: labels }));
    parts.push(
      "Render every text string exactly as written, correctly spelled, fully legible, "
      + "and inside the frame.",
    );
  } else if (text) {
    // ⚠️ SAY HOW THE TYPE IS SET, or the model picks for you and picks badly. Told only
    // to "add the text in a clear spot", nano-banana reached for chunky outlined
    // display type — a meme and short-form-video convention that made an otherwise
    // credible ad read as amateur (dogfooded 2026-08-11). Naming the treatment
    // POSITIVELY is the fix; a "no stickers" prohibition would only summon one.
    // These two are what carries a headline in performing paid social.
    parts.push(
      `Add the text "${text}" set in a clean bold sans, either over a soft dark-to-transparent `
      + "gradient at the top or bottom of the frame, or on a flat panel of brand colour with a "
      + "hard edge against the image. Large, high contrast, inside the frame.",
    );
  }

  return parts.join(" ");
}
