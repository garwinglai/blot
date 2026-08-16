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
 * A plain slice() cut a description mid-word and the instruction ran on as
 * "...all from a single AI c Keep every other text block in place" — one
 * sentence bleeding into the next, with a fragment in between. Every part here
 * is joined with a space, so anything inserted has to close itself.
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
  // THE LOGO. A replicated ad used to come back still wearing the reference
  // brand's mark, because rule 1 below says "leave out the reference's logo and
  // write the brand name as the user's own" — an instruction no model can follow
  // when nobody ever sent it the user's mark. It kept the only logo in the frame.
  // This element is the artwork, so the swap becomes possible instead of implied.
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
  // ⚠️ This line used to read "Keep its own shape and proportions true", which
  // the model read as "keep the catalog photo's geometry" and which fought the
  // line right above it ("place it where the reference's product sits, at the
  // same scale and angle"). Given a reference showing a stacked 3/4 view and a
  // flat top-down catalog shot, that contradiction resolved toward the literal
  // photo: the product got pasted in flat and the reference's staging (the
  // stack, the dog on top of it) vanished. The free-pose licence below is
  // equally wrong here for the original reason — it invites a restage.
  //
  // The resolution is the codebase's usual split, aimed at the template:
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
  // rewrite them FROM. Without it, the nearest available subject matter is the
  // reference's own — see the note on the rewrite line below.
  productFacts = null,
  fidelity = "inspired",
  brandName = null,
  // ⚠️ THE ADVERTISER'S OWN PALETTE, as hex strings. A reference ad carries its
  // owner's colours, and on the inspired path we are building a NEW ad in that
  // style — so the style is what carries over and the colours are this
  // advertiser's. Without this the ad and the landing page it clicks through to
  // are two different brands, which the reader reads as "wrong place".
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
  // NOTHING TO SWAP IN. A business with no product photo (SaaS, a service) can
  // still legitimately say "copy this ad's layout" — the reference is then the only
  // image, and what changes is the words and the subject, not a product.
  //
  // Both branches below are written around a product image that exists ("place the
  // provided product into the spot the reference's product occupies"), so with no
  // element they described an image that was never sent, and the model resolved that
  // by inventing a product to preserve. This says the honest thing instead: keep the
  // layout, re-shoot the subject for this business.
  //
  // ⚠️ Keyed on a SUBJECT, not on list.length. A logo is an element too, so once the
  // advertiser's mark started riding along, a productless replication had exactly one
  // element and fell out of this branch into "place the provided product" — pointing
  // at a logo. A logo is a mark to stamp, never the hero to swap in.
  // ⚠️ THE PALETTE COMES OUT OF THE KEEP-LIST WHEN WE HAVE THE ADVERTISER'S OWN.
  //
  // Exact mode's keep-list used to include "colour palette", which is right when the
  // reference is the owner's own ad and wrong when it is a competitor's: the layout
  // is what they asked to reuse, and the colours are somebody else's identity.
  // Leaving both instructions in ("keep its palette" + "use these hexes") is the
  // contradiction pattern this file keeps getting bitten by, so the keep-list drops
  // the palette rather than arguing with the recolour line below.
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
    // want, not what you don't want". An earlier version of this stacked up
    // prohibitions ("do not restage / reinterpret / redesign / re-crop") and the
    // model still restaged the shot. Naming what to KEEP works better than
    // listing what to avoid, and follows the documented multi-image shape:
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
    // The product swap is a SWAP, not a clearing of the hero region. Without
    // this, "place the product into that spot" read as "replace everything
    // there": a reference whose product was a stack of pads with a dog lying on
    // it came back with the dog gone. Whoever and whatever else is in the
    // reference is part of the layout being replicated.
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

  // ⚠️⚠️ THE GROUNDING USED TO LIVE ENTIRELY INSIDE `if (exact)`, AND THAT IS WHY
  // THE INSPIRED PATH INVENTED A COMPANY.
  //
  // Every fix in the exact branch below — supply the brand name, supply what the
  // advertiser sells, ban the reference's claims — was written against a real
  // failure and then scoped to one fidelity. The inspired path got a single
  // sentence ("imitate its look, don't copy its text") and no facts at all, so it
  // had nothing to write ABOUT and did what a model does with an empty brief: it
  // read the only company in the room, the reference's.
  //
  // Dogfooded 2026-08-14. A `like_this` ad for Blot (a Meta ads tool at blot.dev)
  // came back reading "Seamless file sharing, storage & collaboration" over the
  // domain "blot.ai". Both invented, both plausible, both shipped into a paid ad.
  // The layout was a faithful copy of the reference and the company in it did not
  // exist. So the grounding is hoisted: the same three facts, both fidelities,
  // worded for what each one is doing.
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
    // ⚠️⚠️ SUPPLY THE OTHER BLOCKS, DON'T JUST ASK FOR THEM.
    //
    // "Rewrite its wording to suit this product" is an instruction the model cannot
    // follow: it has never been told what this product's wording IS. So it does the
    // only thing available and paraphrases the reference's. Dogfooded 2026-08-13
    // replicating a competitor's ad — the headline swap worked (it was supplied) and
    // the panel underneath came back "Your marketing tasks automated 24/7 — SEO,
    // Reddit & social. $99/month. Free to start." Blot is a Meta ads tool at $59.
    // A competitor's price and product description, rendered as fact in a paid ad.
    //
    // The headline fix proved the shape: a block WITH content supplied gets replaced,
    // a block without gets paraphrased. So supply them. The generic line below stays
    // as the fallback for blocks we have no copy for — emptying them instead would
    // delete the layout, which is the thing being replicated.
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
    // KEEP the text blocks and rewrite them. An earlier version stripped all
    // text when no headline was supplied, which produced a bare product render
    // with the whole ad — banner, headline, offer bar — deleted. The layout IS
    // the text placement; emptying it throws away the thing being replicated.
    //
    // ⚠️ SAY WHAT THE PRODUCT IS, or "rewrite to suit this product" has nothing
    // to rewrite from. Dogfooded 2026-08-13: headline, support line and price
    // were all supplied correctly and the panel underneath still came back "Your
    // Marketing Agents automated 24/7 — SEO, Social, Content" — the reference's
    // product, lightly reworded, over Blot's logo. The model was asked to write
    // about a product nobody had described to it, so it wrote about the only one
    // it could see. Supplying the facts is the same fix that worked for the
    // headline, the support line and the price; this is the last unsupplied block.
    if (facts) {
      // "For background" earns its keep. Supplied bare, the description was
      // treated as copy and set verbatim into the ad: a reference whose panel
      // held three short lines came back with a full paragraph in it, bold text
      // and all. Right subject matter, wrong artifact — the layout is what exact
      // mode exists to preserve, and a wall of prose is not that layout.
      parts.push(`For background, this advertiser sells: ${facts}`);
    }
    // LENGTH IS PART OF THE LAYOUT. Same reason as the line above: a block
    // rewritten three times longer than the one it replaces has reflowed the ad,
    // which is the one thing exact mode is for.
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
    // ⚠️ This used to name only numbers (reviews, ratings, discounts), so a
    // dogfood replication carried a competitor's badge bar over word for word
    // ("No Training Needed | 100% Leak-Proof") — feature promises the user's
    // product had never been verified against. Naming the SHAPE of the claim
    // rather than just the numeric ones is what closes that.
    // ⚠️ NAME THE BRAND WHEN WE KNOW IT. "Write the brand name as the user's own"
    // was another instruction the model could not follow — it was never told what
    // the name IS, so it left the reference's wordmark sitting there. Same failure
    // as the logo, one line lower.
    parts.push(
      (named
        ? `Write the brand name as "${brandName.trim()}". `
        : "Write the brand name as the user's own. ")
      // ⚠️ THE COLOURS ARE IDENTITY, NOT LAYOUT. Exact mode reuses a layout the owner
      // liked; when the reference is a competitor's ad, its palette is that
      // competitor's brand and carrying it over makes an ad that does not match the
      // page it clicks through to. The reader reads that mismatch as being in the
      // wrong place, and it is paid for at full price. Structure stays, hues change.
      // Stated where the keep-list no longer claims the palette, so the two agree.
      + "Leave out the reference's logo and watermark, and do not carry over any "
      + "claim it makes: review counts, star ratings, prices, discount figures, "
      + "dates or years, guarantees, certifications, what the reference's own product "
      + "does or which channels it covers, feature promises about materials or "
      // ⚠️ SUPERLATIVES ARE A CLAIM SHAPE, AND THIS LIST DID NOT NAME THEM.
      // Dogfooded 2026-08-15 against the Lumi AI reference: the wordmark swapped
      // to Blot, the palette swapped, every panel rewrote — and the strapline under
      // the mark came through verbatim as "The world's first fully automated
      // marketing assistant", now asserted about Blot. It is a market-position
      // claim, not a number, so nothing on the list reached it, and it is exactly
      // the kind a reviewer skims past because it reads like boilerplate.
      + "performance, or market position (world's first, number one, the leading, "
      + "the only). Replace each with wording that is true of this product, or "
      + "leave that area clean.",
    );
    /**
     * ⚠️ "LEAVE OUT THE REFERENCE'S LOGO" NAMES ONE MARK, AND A FRAME HAS MANY.
     * Measured 2026-08-15: an exact replication came back clean at the top level —
     * reference wordmark gone, palette swapped, headline replaced — with a
     * third-party wordmark sitting inside an INSET. It was never "the reference's
     * logo"; it was a logo drawn inside a depicted screen, which the line above
     * does not reach.
     *
     * The t2i path has covered this since the FRAME_EXCLUSIONS rewrite: "every
     * brand name and logo in the frame is this advertiser's own", stated about the
     * WHOLE frame rather than about one mark. Exact mode never got it because it
     * deliberately skips the art director — describing a picture in words and
     * re-rendering it cannot return the original, which is the entire point of
     * asking for the same layout back. So the rule has to be stated here, and it
     * is worded identically on purpose: one rule, two paths, no drift.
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

  // ⚠️⚠️ THE INVENTED DOMAIN — BOTH FIDELITIES, which is why this sits out here.
  //
  // Caught twice in one session, and the second one is the instructive one. The ban
  // went into the inspired branch first, after a `like_this` ad rendered "blot.ai"
  // for a business at blot.dev. The very next dogfood bound as EXACT instead, hit
  // none of that, and shipped "blot.com" in the corner — a second wrong domain, a
  // different code path, same root cause.
  //
  // Exact makes it worse, not better: the reference's layout HAS a URL slot, and
  // "keep every other text block and rewrite its wording" points the model straight
  // at it with nothing true to write there. So it builds one from the brand name and
  // the category, and a plausible domain is the one error a reader will never catch
  // for you — they just fail to arrive.
  //
  // The link is carried by the ad unit, so the picture never needs one and the slot
  // is better empty than wrong.
  parts.push(
    "No web address, domain, @handle or QR code anywhere in the image — if the layout has a "
    + "spot for one, leave that spot clean. The advertiser's mark is its name or logo, never "
    + "a URL; the link is carried by the ad unit, not the picture.",
  );

  return parts.join(" ");
}
