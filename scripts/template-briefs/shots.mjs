// Register id -> the words a user reads on the template card.
//
// ⚠️ THE CARD NAMES THE SHOT, AND THAT IS THE POINT OF THE LIBRARY. A grid of
// nice pictures teaches an owner that Blot makes nice pictures. A grid that also
// says "before and after", "someone using it", "the work being done" teaches
// them that Blot CHOSE those — which is the difference between an image
// generator and an art director, and the difference the avatar is shopping for.
// Same argument src/content/gallery.js makes for the landing strip.
//
// ⚠️ THESE ARE OUR JARGON TRANSLATED, NOT RENAMED. The key is the exact register
// string out of businessTypeRegisters.js, because that string is what gets passed
// to artDirectAd as `assignedRegister`. The value is what it means in plain
// words. Change the value freely; changing a key silently unhooks a template from
// the shot-selection system and it becomes a hand-written image prompt.

export const SHOT_LABELS = {
  // ── ecommerce ────────────────────────────────────────────────────────────
  "problem moment": "The problem, in frame",
  "benefit stack": "The reasons, stacked",
  "payoff in use": "Someone using it",
  "demo / proof": "The product doing the thing",
  "in-situ": "In the room it belongs in",
  "UGC": "Shot like a customer sent it",
  "studio packshot": "The product alone",

  // ── local service ────────────────────────────────────────────────────────
  "the work being done": "The work being done",
  "big type": "The claim, set large",
  "the place": "The place itself",
  "the customer's moment": "The moment it is over",

  // ── saas ─────────────────────────────────────────────────────────────────
  "one card, close up": "One card, close up",
  "big type on brand colour": "The claim, set large",
  "comparison table": "Side by side with the old way",
  "the workflow": "The steps, drawn out",
  "the fix in progress": "Caught mid-fix",
  "interface hero": "The interface, front and centre",
  "the output": "What it produced",
  "before / after workflow": "Before and after",
  "the odd one out": "Nothing like a software ad",
  "conversation": "A conversation",
  "annotated screen": "One thing, called out",
  "diagram / vector": "Drawn as a diagram",
  "the stand-in object": "A real object standing in",

  // Shared by the ecommerce and local-service menus under the same string.
  "before / after": "Before and after",
};

/**
 * Registers this library will never assign, and why. Each one is reachable in
 * production and correct there; what makes it wrong HERE is that a template has
 * no real business behind it, so the evidence these shots are built on would have
 * to be invented.
 *
 * ⚠️ THIS IS THE SAME LINE gen-gallery.mjs DRAWS with allowPersonIdentity:false
 * and allowTestimonial:false. A generated practitioner presented as somebody's
 * dentist is a person who does not exist; a generated quote is an invented
 * review; a generated customer count is a fabricated statistic, which
 * project_shot_selection_layers records as owner-stated and never inferred.
 */
export const FORBIDDEN_REGISTERS = new Set([
  "the customer's own words", // an invented review
  "the person", // a fabricated practitioner
  "founder / talking head", // same
  "proof on the wall", // a fabricated credential
]);
