import { subjectVocabularyFor } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";

const DEFAULT_VOCAB = subjectVocabularyFor("ecommerce");

/**
 * Build an ad-replication instruction for nano-banana, in one of two fidelities.
 *
 * Pure function — no IO, fully unit-testable. Both modes take a reference ad and
 * feature the user's OWN elements (their product, their headshot) in place of
 * whatever the reference showed. They differ in how closely the result tracks
 * the reference:
 *
 *   "inspired" (default) — recreate the LOOK: composition, framing, lighting,
 *     colour mood, energy. The model is free to restage the scene. This is the
 *     right default for "make me something like this".
 *
 *   "exact" — reproduce the LAYOUT: same composition, crop, camera angle,
 *     lighting, palette, and text placement, with only two things swapped — the
 *     product becomes theirs, and the words become theirs. For "replicate this
 *     ad exactly", where the user has decided the reference's layout already
 *     works and wants their business dropped into it.
 *
 * Image-to-image with an ordered array: the reference is ALWAYS the first image;
 * the user's elements follow in order, each identity-locked. This instruction
 * refers to images by position to match what the replicate_ad tool passes:
 * [reference, element_1, element_2, ...].
 *
 * Rules that hold in BOTH modes:
 *  1. Never reproduce the reference's logo, brand name, watermark, or other brand
 *     marks. Layout is fair game and is what the user is actually after; a
 *     competitor's trademarks are not, in either mode.
 *  2. Lock each element's identity. A product stays unmistakably itself (shape,
 *     colors, materials, label) — same discipline as buildAdInstruction. A person
 *     keeps their face, hair, skin tone, and likeness unchanged.
 *  3. Faithful, not inflated. Carry the reference's mood and the user's direction;
 *     invent no extra subjects, props, or story.
 *
 * @param {Object} args
 * @param {Array<{role?: ('product'|'person'|'object'|'logo'|null), note?: string|null}>} [args.elements]
 *        one entry per ELEMENT image (i.e. excluding the reference), in order.
 *        role drives the identity-lock language; note carries an optional hint.
 *        `logo` is the advertiser's own mark and must be LAST, so the ordinals in
 *        the instruction line up with the image array the caller sends.
 * @param {string|null} [args.prompt] — optional direction in the user's terms
 *        ("make it sunnier", "keep the product front and center")
 * @param {string|null} [args.headline] — short in-image text to bake (optional)
 * @param {'inspired'|'exact'} [args.fidelity="inspired"] — how closely to track
 *        the reference. See above.
 * @returns {string}
 */

const MAX_NOTE_CHARS = 200;
// A business description is written for a webpage, not an image prompt. Two
// sentences of it is the useful part; the rest is integrations and adjectives.
const MAX_FACTS_CHARS = 320;

/**
 * Trim prose to a whole sentence and guarantee it ends in a full stop.
 *
 * Every part of the instruction is joined with a space, so anything inserted has
 * to close itself, or a mid-word cut runs into the next sentence.
 */
function toSentences(text, max = MAX_FACTS_CHARS) {
  const t = String(text || "").trim().replace(/\s+/g, " ");
  if (!t) return "";
  if (t.length <= max) return /[.!?]$/.test(t) ? t : `${t}.`;
  const cut = t.slice(0, max);
  const lastStop = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("! "), cut.lastIndexOf("? "));
  // Prefer a sentence break, but not one so early it throws the description away.
  if (lastStop >= max / 3) return cut.slice(0, lastStop + 1);
  const lastSpace = cut.lastIndexOf(" ");
  const words = lastSpace > 0 ? cut.slice(0, lastSpace) : cut;
  return `${words.replace(/[\s,;:—-]+$/, "")}.`;
}

// Element images start at position 2 (the reference is image 1), so element i
// (0-indexed) is the (i + 2)-th image. Words read cleaner than "image 2".
const ORDINALS = ["second", "third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth", "tenth"];

function ordinalFor(elementIndex) {
  return ORDINALS[elementIndex] || `image ${elementIndex + 2}`;
}

function lockFor(ordinal, role, note, exact = false, vocab = DEFAULT_VOCAB) {
  const where = ordinal.startsWith("image") ? `The ${ordinal}` : `The ${ordinal} image`;
  const hint = note ? ` (${note.trim().slice(0, MAX_NOTE_CHARS)})` : "";
  // The logo element is the advertiser's actual artwork, so the model can swap it
  // for the reference's mark. Without the artwork it keeps the only logo it has.
  if (role === "logo") {
    return (
      `${where} is this advertiser's own logo${hint}. Place it where the reference `
      + "puts its brand mark, at a similar size, and reproduce it exactly as given: "
      + "same shape, lettering, and proportions. It replaces the reference's mark "
      + "entirely — do not show both, and do not redraw or restyle it."
    );
  }
  if (role === "person") {
    return (
      `${where} is a person${hint} — feature this exact person. Keep their face, ` +
      "hair, skin tone, and likeness unchanged; do not alter their identity."
    );
  }
  // product / object / unspecified all get the subject-style identity lock, in
  // the vocabulary of THIS business. A florist has no label to preserve and a
  // dashboard has no materials — see subjectVocabularyFor.
  const kind = role === "object" ? "an object" : vocab.noun;
  const design = `${where} is ${kind}${hint} — ${
    role === "object"
      ? "keep its design exactly as shown: same colors, materials, pattern, and label"
      : vocab.lock
  }.`;
  // On EXACT the pose is dictated by the REFERENCE — never by the supplied
  // product photo, and never free.
  //
  // ⚠️ Do not add "keep its own shape and proportions". The model reads that as the
  // catalog photo's geometry, pastes the product in flat, and loses the reference's
  // staging. The free-pose licence is wrong here too, since it invites a restage.
  // DESIGN is locked to the photo, POSE is taken from the reference.
  if (exact) {
    return (
      `${design} Present it the way the reference presents its own product: the ` +
      "same viewing angle, the same arrangement and quantity (a stack stays a " +
      "stack, a flat lay stays a flat lay, a held or worn item stays held or " +
      "worn), and the same scale in frame. Re-render the product into that " +
      "arrangement so it sits in the scene with the reference's own lighting and " +
      "contact shadows on it, rather than pasting the supplied photo in. Only its " +
      "design carries over — never its own framing, crop, or background."
    );
  }
  // Inspired: design is locked, POSE is not — matching a reference ad's
  // composition often needs the product at a different angle or state than the
  // catalog photo, and locking proportions blocks exactly that.
  return `${design} It can be posed however the composition needs. Do not redesign it.`;
}

export function buildReplicationInstruction({
  elements = [],
  prompt = null,
  headline = null,
  // The ad's own supporting line and real price. Exact replication only — see the
  // block below. Null means "we have nothing for that block", which falls back to
  // the generic rewrite instruction rather than emptying the layout.
  supportText = null,
  priceLabel = null,
  // One sentence on what this advertiser actually sells. The blocks we have no
  // copy for are rewritten by the image model, and this is the only thing it can
  // rewrite them FROM. Without it, the model writes about the reference's product.
  productFacts = null,
  fidelity = "inspired",
  brandName = null,
  // ⚠️ The advertiser's own palette, as hex strings. The reference's colours are
  // its owner's brand. Without this, the ad and the landing page it clicks through
  // to read as two different brands.
  brandColors = [],
  // What this advertiser actually sells, so the identity lock speaks its language
  // instead of assuming a physical SKU. See subjectVocabularyFor.
  businessType = "ecommerce",
} = {}) {
  const vocab = subjectVocabularyFor(businessType);
  const list = Array.isArray(elements) ? elements : [];
  const exact = fidelity === "exact";
  const parts = [];
  const named = typeof brandName === "string" && brandName.trim();
  const facts = toSentences(productFacts);
  const palette = (Array.isArray(brandColors) ? brandColors : [])
    .filter((c) => typeof c === "string" && c.trim())
    .slice(0, 4);

  const total = list.length + 1; // +1 for the reference image
  // No subject to swap in. A business with no product photo (SaaS, a service) can
  // still say "copy this ad's layout". The words and the subject change, not a
  // product. The other branches assume a product image exists, and with none sent
  // the model invents a product to preserve.
  //
  // ⚠️ Keyed on a SUBJECT, not on list.length. A logo is an element too, and a logo
  // is a mark to stamp, never the hero to swap in.
  //
  // ⚠️ With the advertiser's palette, the keep-list drops "colour palette". The
  // reference may be a competitor's, and "keep its palette" plus "use these hexes"
  // is a contradiction the model resolves badly.
  const keepsPalette = palette.length === 0;
  const paletteClause = keepsPalette ? "colour palette, " : "";
  const hasSubject = list.some((el) => (el?.role || null) !== "logo");
  if (!hasSubject) {
    parts.push(
      exact
        ? `You are given ${total} image(s). Use the first as an exact layout template: keep its `
          + `composition, crop, camera angle, lighting, ${paletteClause}and the position, size, `
          + "and styling of every text block. Re-render the subject that occupies its hero area "
          + "as the equivalent for this advertiser, at the same scale, angle, and lighting."
        : `You are given ${total} image(s). The first is a reference ad. Imitate its overall look `
          + "— composition, framing, camera angle, lighting, colour mood, and energy — in a new "
          + "advertising image for this advertiser. Take its style, not its text, logos, or the "
          + "specific product or person it shows.",
    );
  } else if (exact) {
    // Positive framing, per Google's nano-banana guidance: "describe what you
    // want, not what you don't want". Naming what to KEEP holds the shot better
    // than a list of prohibitions, and follows the documented multi-image shape:
    // [references] + [relationship] + [what changes].
    parts.push(
      `You are given ${total} image(s). Use the first image as an exact layout ` +
      "template. Keep its composition, crop, camera angle, background, lighting, " +
      `shadows, ${paletteClause}and the position, size, and styling of every text ` +
      "block exactly as they are.",
    );
    parts.push(
      `Place the provided ${vocab.noun === "a product" ? "product" : vocab.noun.replace(/^an? /, "")} `
      + "into the spot the reference's own subject occupies, at the same scale, angle, and lighting.",
    );
    // The product swap is a SWAP, not a clearing of the hero region. Without this,
    // "place the product into that spot" also removes whoever else is there (a pet
    // lying on the product). Everything else in the reference is part of the layout.
    parts.push(
      "Keep every other subject in the reference exactly as it is — any person, " +
      "pet, hand, or prop stays, in the same position and pose, and in the same " +
      "physical relationship to the product (resting on it, holding it, beside it).",
    );
  } else {
    parts.push(
      `You are given ${total} image(s). The first image is a reference ad — imitate ` +
      "its overall look: composition, framing, camera angle, lighting, color mood, " +
      "and energy. Do NOT copy its text, logos, brand marks, or the specific " +
      "product or person it shows.",
    );
  }

  // Identity lock per element, by position.
  list.forEach((el, i) => {
    parts.push(lockFor(ordinalFor(i), el?.role || null, el?.note || null, exact, vocab));
  });

  // The synthesis line — recreate the style, feature the user's elements. Skipped
  // with no elements: the opening clause above already stated the whole job, and
  // "features the provided element(s)" would point at images that don't exist.
  if (!exact && list.length > 0) {
    parts.push(
      "Build a new advertising image that recreates the reference's style but " +
      "features the provided element(s) instead of whatever the reference showed.",
    );
  }

  // Optional direction from the user. Faithful — no invented props.
  const direction = (prompt || "").trim();
  if (direction) {
    parts.push(`Direction: ${direction}. Do not add unrelated subjects or props.`);
  }

  // Optional short in-image text — quoted verbatim so it renders accurately
  // (nano-banana renders quoted strings most reliably).
  if (headline && headline.trim()) {
    parts.push(
      exact
        // In exact mode the words have a home already — say which block.
        ? `Set the main headline to "${headline.trim()}", in the same typeface, weight, and colour as the text it replaces.`
        : `Add the text "${headline.trim()}" in a clear, legible spot that fits the composition.`,
    );
  }

  // ⚠️ Both fidelities need grounding: brand name, what the advertiser sells, and
  // a ban on the reference's claims. With only "imitate its look" and no facts, the
  // model writes about the reference's company and invents plausible copy for it.
  if (!exact) {
    if (named) {
      parts.push(`This ad is for "${brandName.trim()}" — any brand name in the frame is theirs.`);
    }
    if (facts) {
      parts.push(
        `Every word in the image is about what THIS advertiser sells: ${facts} `
        + "Write nothing about the reference's product, its category, or its features — you are "
        + "taking its design, not its business.",
      );
    }
    // The reference's palette is its OWNER's identity. On this path we are making a
    // new ad, so the composition carries over and the colours do not.
    if (palette.length) {
      parts.push(
        `Recolour it to this advertiser's palette — ${palette.join(", ")} — and use those for the `
        + "headline plates, buttons, pills, callouts and any interface chrome. Keep the "
        + "reference's composition, contrast and energy; take its layout, not its colours.",
      );
    }
    // Same shape as the exact-mode ban below, and for the same reason: another
    // company's proof presented as this advertiser's is a false claim in a paid ad.
    parts.push(
      "Carry over none of the reference's claims: prices, review counts, star ratings, discounts, "
      + "guarantees, certifications, dates, market position (world's first, number one, the "
      + "leading, the only), or what its product does. Leave out its logo, wordmark and watermark.",
    );
  }

  if (exact) {
    // ⚠️ Supply the other blocks, do not just ask for them. A block with content
    // supplied gets replaced. A block without gets paraphrased from the reference,
    // which can put a competitor's price and product description in the ad as fact.
    // The generic rewrite line below is the fallback for blocks we have no copy for.
    // Emptying them instead would delete the layout being replicated.
    const support = (supportText || "").trim();
    if (support) {
      parts.push(
        `Set the supporting line under the headline to "${support}", in the same `
        + "typeface, weight, and colour as the text it replaces.",
      );
    }
    // Price is the single most dangerous carry-over: it reads as this advertiser's
    // own and it is checkable. Give the real one rather than trusting the negative
    // list below to hold.
    const price = (priceLabel || "").trim();
    if (price) {
      parts.push(`Wherever the layout shows a price, it reads "${price}".`);
    }
    // Keep the text blocks and rewrite them. The layout IS the text placement, and
    // stripping the text deletes the ad (banner, headline, offer bar).
    //
    // ⚠️ Say what the product is, or "rewrite to suit this product" has nothing to
    // rewrite from, and the model rewords the reference's product copy.
    if (facts) {
      // "For background" matters. Supplied bare, the description is set verbatim
      // into the ad as a paragraph, which breaks the layout exact mode preserves.
      parts.push(`For background, this advertiser sells: ${facts}`);
    }
    // Length is part of the layout. A block rewritten much longer than the one it
    // replaces reflows the ad.
    parts.push(
      "Keep every other text block in place and rewrite its wording to suit this " +
      (facts ? "advertiser's own product" : "product") +
      ", at the same length as the text it replaces, in the same typeface, " +
      "weight, and colour.",
    );
    // Carrying over the reference's claims would put another company's proof on
    // the user's ad as a factual claim about THEIR business. Layout is fair to
    // reuse; someone else's proof is not, and neither is their brand.
    //
    // ⚠️ Name the SHAPE of each claim (feature promises, badges, market position),
    // not just the numeric ones, or a competitor's badge bar carries over word for word.
    // ⚠️ Name the brand when we know it. Told only "the user's own", the model
    // leaves the reference's wordmark in place.
    parts.push(
      (named
        ? `Write the brand name as "${brandName.trim()}". `
        : "Write the brand name as the user's own. ")
      + "Leave out the reference's logo and watermark, and do not carry over any "
      + "claim it makes: review counts, star ratings, prices, discount figures, "
      + "dates or years, guarantees, certifications, what the reference's own product "
      + "does or which channels it covers, feature promises about materials or "
      // ⚠️ Superlatives are a claim shape too. A market-position strapline ("the
      // world's first...") otherwise carries over verbatim, asserted about this brand.
      + "performance, or market position (world's first, number one, the leading, "
      + "the only). Replace each with wording that is true of this product, or "
      + "leave that area clean.",
    );
    /**
     * ⚠️ "Leave out the reference's logo" names one mark, and a frame has many,
     * including a wordmark drawn inside a depicted screen. This is the whole-frame
     * rule from FRAME_EXCLUSIONS, worded to match. Exact mode skips the art
     * director, so the rule has to be stated here.
     */
    parts.push(
      "Every brand name and logo in the frame is this advertiser's own — including any "
      + "inside a screen, on a device, on packaging or on a sign within the picture.",
    );
    if (palette.length) {
      parts.push(
        `Recolour it to this advertiser's palette — ${palette.join(", ")}. Every coloured `
        + "panel, block, button, pill and piece of interface chrome takes one of those, and "
        + "type stays legible against whatever it sits on. Change only the HUES: every block "
        + "keeps its exact position, size, shape and proportion, and the layout is untouched.",
      );
    }
  }

  // ⚠️ No domain in either fidelity. Asked to fill a layout's URL slot, the model
  // builds a plausible domain from the brand name, and a wrong domain is an error
  // the reader never catches. The link is carried by the ad unit, so the slot is
  // better empty than wrong.
  parts.push(
    "No web address, domain, @handle or QR code anywhere in the image — if the layout has a "
    + "spot for one, leave that spot clean. The advertiser's mark is its name or logo, never "
    + "a URL; the link is carried by the ad unit, not the picture.",
  );

  return parts.join(" ");
}
