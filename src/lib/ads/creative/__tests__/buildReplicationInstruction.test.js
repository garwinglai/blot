import { describe, it, expect } from "vitest";
import { buildReplicationInstruction } from "../buildReplicationInstruction";

describe("buildReplicationInstruction", () => {
  it("frames the first image as a style reference, not content to copy", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(out).toContain("first image is a reference ad");
    expect(out).toMatch(/composition, framing/);
    // IP-safety: never reproduce the reference's text/logos or its product/person.
    expect(out).toMatch(/do not copy its text, logos/);
    expect(out).toMatch(/specific\s+product or person/);
  });

  it("counts every image (reference + elements)", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }, { role: "person" }] });
    expect(out).toContain("You are given 3 image(s)");
  });

  it("locks a product element's identity (keep it exactly as shown)", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(out).toContain("the second image is a product");
    expect(out).toMatch(/keep its design exactly as shown/);
    expect(out).toMatch(/do not redesign it/);
  });

  it("preserves a person's face and likeness for a person element", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "person" }] }).toLowerCase();
    expect(out).toContain("the second image is a person");
    expect(out).toMatch(/face, hair, skin tone, and likeness unchanged/);
    expect(out).toMatch(/do not alter their identity/);
  });

  it("addresses each element by its ordinal position", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "product" }, { role: "person" }],
    }).toLowerCase();
    expect(out).toContain("the second image is a product");
    expect(out).toContain("the third image is a person");
  });

  it("defaults an unspecified role to the product identity lock", () => {
    const out = buildReplicationInstruction({ elements: [{}] }).toLowerCase();
    expect(out).toContain("the second image is a product");
  });

  it("carries the user's direction faithfully without inventing props", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "product" }],
      prompt: "keep the product front and center",
    });
    expect(out).toContain("Direction: keep the product front and center.");
    expect(out).toMatch(/do not add unrelated subjects or props/i);
  });

  it("quotes in-image headline text verbatim", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "product" }],
      headline: "50% OFF",
    });
    expect(out).toContain('Add the text "50% OFF"');
  });

  it("omits direction and headline lines when not provided", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] });
    expect(out).not.toMatch(/Direction:/);
    expect(out).not.toMatch(/Add the text/);
  });

  // NO ELEMENTS IS A REAL CASE, not just a not-throwing case: a SaaS or service
  // business has no product photo and can still say "copy this ad's layout". This
  // used to fall through to the with-a-product wording, so the instruction told the
  // model it had been given a product image to preserve when only the reference was
  // sent — and a model told to keep a product it cannot see invents one.
  it("describes only the reference when there is no element to swap in", () => {
    const out = buildReplicationInstruction({ elements: [] });
    expect(out).toContain("You are given 1 image");
    expect(out).toMatch(/reference ad/i);
    expect(out).toMatch(/imitate its overall look/i);
    // Nothing may point at an image that was never attached.
    expect(out).not.toMatch(/the second image/i);
    expect(out).not.toMatch(/the provided product/i);
    expect(out).not.toMatch(/provided element/i);
  });

  // ── The advertiser's own mark (issue #8) ─────────────────────────────────────
  //
  // A replicated ad shipped still wearing the reference brand's logo. Rule 1 told
  // the model to "leave out the reference's logo and write the brand name as the
  // user's own", which it cannot do without the artwork, so it kept the only mark
  // in the frame.
  describe("the logo element", () => {
    it("tells the model to put the advertiser's mark where the reference's sits", () => {
      const out = buildReplicationInstruction({
        elements: [{ role: "product" }, { role: "logo" }],
        fidelity: "exact",
      });
      expect(out).toMatch(/The third image is this advertiser's own logo/);
      expect(out).toMatch(/where the reference puts its brand mark/i);
      expect(out).toMatch(/replaces the reference's mark entirely/i);
      expect(out).toMatch(/do not show both/i);
    });

    it("reproduces the mark exactly rather than restyling it", () => {
      const out = buildReplicationInstruction({ elements: [{ role: "logo" }] });
      expect(out).toMatch(/same shape, lettering, and proportions/i);
      expect(out).toMatch(/do not redraw or restyle it/i);
    });

    // ⚠️ THE TRAP. A logo IS an element, so once it started riding along, a
    // productless replication had exactly one element and fell off the
    // nothing-to-swap-in branch straight into "place the provided product into the
    // spot the reference's product occupies" — pointing at a logo. Keying on a
    // SUBJECT rather than on element count is what closes it.
    it("a logo alone is still nothing to swap in", () => {
      const out = buildReplicationInstruction({ elements: [{ role: "logo" }], fidelity: "exact" });
      expect(out).toContain("You are given 2 image(s)");
      expect(out).toMatch(/exact layout template/i);
      expect(out).not.toMatch(/place the provided product/i);
      expect(out).not.toMatch(/keep its design exactly as shown/i);
      // ...and the logo is still described, because that image really was sent.
      expect(out).toMatch(/advertiser's own logo/);
    });

    it("a logo alongside a product keeps the product swap", () => {
      const out = buildReplicationInstruction({
        elements: [{ role: "product" }, { role: "logo" }],
        fidelity: "exact",
      });
      expect(out).toContain("You are given 3 image(s)");
      expect(out).toMatch(/Place the provided product into the spot/i);
    });

    it("counts the logo in the image total so the ordinals line up", () => {
      const out = buildReplicationInstruction({ elements: [{ role: "product" }, { role: "logo" }] });
      expect(out).toContain("You are given 3 image(s)");
      expect(out).toMatch(/The second image is a product/);
      expect(out).toMatch(/The third image is this advertiser's own logo/);
    });
  });

  describe("naming the brand", () => {
    it("writes the actual name when we know it", () => {
      const out = buildReplicationInstruction({
        elements: [{ role: "product" }], fidelity: "exact", brandName: "Blot",
      });
      expect(out).toMatch(/Write the brand name as "Blot"/);
    });

    it("falls back to the generic phrasing when we do not", () => {
      const out = buildReplicationInstruction({ elements: [{ role: "product" }], fidelity: "exact" });
      expect(out).toMatch(/Write the brand name as the user's own/);
    });

    it("ignores a blank name rather than writing an empty quote", () => {
      const out = buildReplicationInstruction({
        elements: [{ role: "product" }], fidelity: "exact", brandName: "   ",
      });
      expect(out).toMatch(/Write the brand name as the user's own/);
      expect(out).not.toMatch(/as ""/);
    });
  });

  it("keeps the layout template framing on exact with no element either", () => {
    const out = buildReplicationInstruction({ elements: [], fidelity: "exact" });
    expect(out).toContain("You are given 1 image");
    expect(out).toMatch(/exact layout template/i);
    expect(out).not.toMatch(/the second image/i);
    expect(out).not.toMatch(/place the provided product/i);
    // The text blocks ARE the layout being kept, so they still get rewritten.
    expect(out).toMatch(/rewrite its wording/i);
  });

  it("includes an element note in parentheses when provided", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "person", note: "the founder" }],
    });
    expect(out).toContain("(the founder)");
  });
});

describe("buildReplicationInstruction — fidelity: exact", () => {
  const exact = (args = {}) =>
    buildReplicationInstruction({ elements: [{ role: "product" }], fidelity: "exact", ...args });

  it("names what to KEEP instead of stacking up prohibitions", () => {
    // Google's nano-banana guidance is explicit: describe what you want, not
    // what you don't. The prohibition-heavy version restaged the shot anyway.
    const out = exact().toLowerCase();
    expect(out).toMatch(/use the first image as an exact layout template/);
    expect(out).toMatch(/composition, crop, camera angle, background, lighting/);
    expect(out).toMatch(/position, size, and styling of every text block/);
    expect(out).not.toMatch(/do not restage|do not reinterpret|do not re-crop|do not .improve./);
  });

  it("takes the product's pose from the REFERENCE — not free, not from the photo", () => {
    // Two wrong answers here, both shipped at some point:
    //   1. The inspired free-pose licence ("posed however the composition
    //      needs") invites a restage, which is not what exact means.
    //   2. "Keep its own shape and proportions true" locked the pose to the
    //      SUPPLIED PHOTO's geometry, which fought "place it where the
    //      reference's product sits, at the same scale and angle". Given a
    //      stacked 3/4 reference and a flat top-down catalog shot, the model
    //      resolved that contradiction by pasting the flat photo in.
    // Right answer: design from the photo, pose from the reference.
    const out = exact().toLowerCase();
    expect(out).not.toMatch(/posed however the composition needs/);
    expect(out).not.toMatch(/keep its own shape and proportions true/);
    expect(out).toMatch(/present it the way the reference presents its own product/);
    expect(out).toMatch(/same arrangement and quantity/);
    expect(out).toMatch(/a stack stays a stack/);
    // Design is still locked — that half was never wrong.
    expect(out).toMatch(/keep its design exactly as shown/);
    // Inspired keeps the free-pose licence, which is correct there.
    const loose = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(loose).toMatch(/posed however the composition needs/);
    expect(loose).not.toMatch(/present it the way the reference presents/);
  });

  it("keeps the reference's OTHER subjects through the product swap", () => {
    // The swap is a swap, not a clearing of the hero region. A reference whose
    // product was a stack of pads with a dog lying on it came back with no dog.
    const out = exact().toLowerCase();
    expect(out).toMatch(/keep every other subject in the reference exactly as it is/);
    expect(out).toMatch(/person, pet, hand, or prop stays/);
    expect(out).toMatch(/same physical relationship to the product/);
  });

  it("drops the inspired-mode wording that invites a new scene", () => {
    // This is the whole bug: "imitate its overall look" + "build a new
    // advertising image" is an instruction to make something similar.
    const out = exact().toLowerCase();
    expect(out).not.toMatch(/imitate its overall look/);
    expect(out).not.toMatch(/build a new advertising image/);
    expect(out).not.toMatch(/recreates the reference's style/);
  });

  it("places the product where the reference's product sat", () => {
    const out = exact().toLowerCase();
    // "the reference's own subject" rather than "product" — the reference might be
    // an ad for a service or a screen, and the swap works the same either way.
    expect(out).toMatch(/place the provided product into the spot the reference's own subject occupies/);
    expect(out).toMatch(/same scale, angle, and lighting/);
    expect(out).toMatch(/keep its design exactly as shown/); // shared identity lock
  });

  it("sets the headline in the reference's own type when given wording", () => {
    const out = exact({ headline: "50% OFF" });
    expect(out).toContain('Set the main headline to "50% OFF"');
    expect(out.toLowerCase()).toMatch(/same typeface, weight, and colour as the text it replaces/);
    // Never the inspired-mode "find a nice spot" phrasing.
    expect(out).not.toMatch(/Add the text/);
  });

  it("KEEPS and rewrites the remaining text rather than deleting it", () => {
    // The bug this replaced: with no headline supplied, exact mode used to strip
    // every text block, returning a bare product render with the whole ad — the
    // banner, headline, and offer bar — gone. The text placement IS the layout.
    for (const args of [{}, { headline: "50% OFF" }]) {
      const out = exact(args).toLowerCase();
      expect(out).toMatch(/keep every other text block in place and rewrite its wording/);
      expect(out).not.toMatch(/remove every piece of text/);
    }
  });

  it("blocks the competitor's brand marks AND every claim they make", () => {
    // Carrying a claim over puts another company's proof on the user's ad as a
    // factual statement about THEIR business. Naming only the numeric claims
    // wasn't enough: a dogfood replication carried a competitor's badge bar
    // over word for word ("No Training Needed | 100% Leak-Proof") — feature
    // promises this product had never been verified against.
    for (const args of [{}, { headline: "50% OFF" }]) {
      const out = exact(args).toLowerCase();
      expect(out).toMatch(/leave out the reference's logo and watermark/);
      expect(out).toMatch(/review counts, star ratings, prices, discount figures/);
      expect(out).toMatch(/guarantees, certifications/);
      expect(out).toMatch(/feature promises/);
      // ⚠️ PRICE AND PRODUCT DESCRIPTION were added 2026-08-13. A replication of a
      // competitor's ad carried "$99/month" and "SEO, Reddit & social" onto a $59
      // Meta-ads product — a false price and someone else's product, as fact.
      expect(out).toMatch(/what the reference's own product does or which channels it covers/);
      expect(out).toMatch(/write the brand name as the user's own/);
      // Replace with something true, don't just blank the area.
      expect(out).toMatch(/wording that is true of this product/);
    }
  });

  it("still carries an explicit user direction when there is one", () => {
    const out = exact({ prompt: "make the background warmer" });
    expect(out).toContain("Direction: make the background warmer.");
  });

  it("leaves inspired mode as the default for callers that pass nothing", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }] }).toLowerCase();
    expect(out).toMatch(/imitate its overall look/);
    expect(out).not.toMatch(/reproduce it exactly as a template/);
  });
});

describe("buildReplicationInstruction — describing the advertiser", () => {
  const LONG =
    "blot sub — Blot is an AI-powered marketing assistant that automates your entire Meta "
    + "(Facebook & Instagram) ad campaigns from strategy through execution. It learns your brand, "
    + "generates on-brand ads in seconds, and continuously monitors performance to surface insights "
    + "and recommended actions. Integrations with Meta, Shopify, and Canva enable a seamless, "
    + "agency-level workflow all from a single AI chat interface.";

  const build = (productFacts) =>
    buildReplicationInstruction({ elements: [], fidelity: "exact", productFacts });

  it("states what the advertiser sells", () => {
    expect(build("A designer pet pee pad.")).toContain(
      "For background, this advertiser sells: A designer pet pee pad.",
    );
  });

  // ⚠️ Supplied without "for background", the description was set into the ad
  // verbatim: a panel that held three short lines came back a full paragraph.
  // The facts are there to write FROM, and a rewritten block that outgrows the
  // one it replaces has reflowed the layout exact mode exists to keep.
  it("frames the facts as background rather than as copy to render", () => {
    const out = build("A designer pet pee pad.");
    expect(out).toContain("For background,");
    expect(out).toContain("at the same length as the text it replaces");
  });

  it("holds the length rule even with no facts to give", () => {
    expect(build(null)).toContain("at the same length as the text it replaces");
  });

  // ⚠️ A plain slice cut this description mid-word and the instruction ran on as
  // "...all from a single AI c Keep every other text block in place" — a fragment
  // welded to the next sentence. Everything here is joined with a space, so an
  // inserted sentence has to close itself.
  it("cuts a long description at a sentence, never mid-word", () => {
    const out = build(LONG);
    const stated = out.match(/this advertiser sells: (.*?) Keep every other text block/)[1];
    expect(stated.length).toBeLessThanOrEqual(320);
    expect(stated).toMatch(/\.$/);
    expect(stated).toContain("automates your entire Meta");
    expect(out).not.toContain("a single AI c ");
  });

  it("closes a description that came in without a full stop", () => {
    expect(build("Runs your Meta ads")).toContain(
      "For background, this advertiser sells: Runs your Meta ads.",
    );
  });

  it("keeps whole words when the text has no sentence break to cut at", () => {
    const stated = build("word ".repeat(200).trim()).match(
      /this advertiser sells: (.*?) Keep every other/,
    )[1];
    expect(stated.length).toBeLessThanOrEqual(320);
    expect(stated).toMatch(/word\.$/);
  });

  it("says nothing when there is nothing to say", () => {
    expect(build(null)).not.toContain("advertiser sells");
    expect(build("   ")).not.toContain("advertiser sells");
  });

  // ⚠️ REVERSED 2026-08-14, owner's call, on live evidence. This used to assert that
  // inspired mode says nothing about the advertiser — the reasoning being that it
  // keeps none of the reference's text blocks, so there is nothing to rewrite.
  //
  // That reasoning is wrong about what the image model does. It keeps no text
  // blocks, but it still WRITES words, and with no facts it writes them about the
  // only business described to it: the reference's. Dogfooded 2026-08-14, a
  // `like_this` ad for a Meta ads tool came back reading "Seamless file sharing,
  // storage & collaboration" over an invented domain. Both fidelities need the
  // facts; they just use them differently.
  it("describes the advertiser in inspired mode too, so the words are about THEM", () => {
    const out = buildReplicationInstruction({
      elements: [], fidelity: "inspired", productFacts: "A designer pet pee pad.",
    });
    expect(out).toMatch(/THIS advertiser sells: A designer pet pee pad\./);
    expect(out).toMatch(/not its business/i);
  });

  // ⚠️ CAUGHT TWICE, ON BOTH PATHS. "blot.ai" came out of inspired, the ban went in
  // there, and the next dogfood bound as EXACT and shipped "blot.com". Exact is the
  // worse case: the reference's layout has a URL slot and "rewrite every other text
  // block" aims the model at it with nothing true to put there.
  it.each(["inspired", "exact"])("bans an invented domain on the %s path", (fidelity) => {
    const out = buildReplicationInstruction({ elements: [], fidelity });
    expect(out).toMatch(/no web address, domain, @handle or QR code/i);
    expect(out).toMatch(/leave that spot clean/i);
  });

  it("recolours an inspired restaging to the advertiser's palette", () => {
    const out = buildReplicationInstruction({
      elements: [], fidelity: "inspired", brandColors: ["#7D8791", "#BBA8CF"],
    });
    expect(out).toMatch(/#7D8791, #BBA8CF/);
    expect(out).toMatch(/take its layout, not its colours/i);
  });

  // ⚠️ EXACT RECOLOURS TOO — reversed within the hour, on live evidence. The first
  // cut left exact alone, reasoning that the owner asked for THAT layout and its
  // palette is part of it. True when the reference is their own ad; false and
  // damaging when it is a competitor's, which is the common case. Dogfooding it, a
  // "keep the layout" request bound as exact and the ad came back in the reference
  // brand's blue — the precise ad-to-landing-page mismatch this work is about.
  // Structure is what exact preserves; hue is identity.
  it("recolours an exact replication to the advertiser's palette", () => {
    const out = buildReplicationInstruction({
      elements: [], fidelity: "exact", brandColors: ["#7D8791", "#BBA8CF"],
    });
    expect(out).toMatch(/#7D8791, #BBA8CF/);
    expect(out).toMatch(/Change only the HUES/);
    // And it must not ALSO order the reference's palette kept — that contradiction
    // is what makes the model pick neither.
    expect(out).not.toMatch(/colour palette, and the position/);
  });

  it("keeps the reference palette when the advertiser has none on file", () => {
    const out = buildReplicationInstruction({ elements: [], fidelity: "exact" });
    expect(out).toMatch(/colour palette/);
    expect(out).not.toMatch(/Change only the HUES/);
  });
});

/**
 * ⚠️ WHAT THE ADVERTISER ACTUALLY SELLS.
 *
 * Replication was the last creative path that never saw businessType, so every
 * one of them spoke as if it were swapping a physical SKU. Live 2026-08-13: an
 * event-florals business was told to preserve its service's "label", and a SaaS
 * ad was told to keep a dashboard's "materials". The art director has been
 * business-typed since businessTypeRegisters existed; this makes them agree.
 */
describe("buildReplicationInstruction — the subject's own vocabulary", () => {
  const forType = (businessType) =>
    buildReplicationInstruction({
      elements: [{ role: "product" }],
      fidelity: "exact",
      businessType,
    });

  it("keeps materials and a label for a physical product", () => {
    const out = forType("ecommerce");
    expect(out).toContain("is a product");
    expect(out).toMatch(/same colors, materials, pattern, and label/);
  });

  it("calls a service's subject the business's own work, with no label to keep", () => {
    const out = forType("local_service");
    expect(out).toContain("is this business's own work");
    expect(out).toMatch(/the same arrangement, materials, colours and styling/);
    expect(out).not.toMatch(/pattern, and label/);
  });

  it("calls a SaaS subject an interface, and locks layout rather than materials", () => {
    const out = forType("saas");
    expect(out).toContain("is an interface");
    expect(out).toMatch(/keep its layout, its own text, and its colours/);
    // Scoped to the identity-lock sentence: "materials" legitimately appears later
    // in the do-not-carry list ("feature promises about materials or performance").
    const lock = out.match(/The second image is an interface[^.]*\./)[0];
    expect(lock).not.toMatch(/materials/);
  });

  it("defaults to the product vocabulary when no type is given", () => {
    const out = buildReplicationInstruction({ elements: [{ role: "product" }], fidelity: "exact" });
    expect(out).toContain("is a product");
  });

  // A person and a logo are the same whatever the business sells.
  it("leaves the person and logo locks alone", () => {
    const out = buildReplicationInstruction({
      elements: [{ role: "person" }, { role: "logo" }],
      fidelity: "exact",
      businessType: "local_service",
    });
    expect(out).toMatch(/is a person/);
    expect(out).toMatch(/hair, skin tone, and likeness unchanged/);
    expect(out).toMatch(/is this advertiser's own logo/);
  });

  /**
   * ⚠️ THE INSET HOLE. "Leave out the reference's logo and watermark" names ONE
   * mark, and a frame has many: an exact replication came back clean at the top
   * level with a third-party wordmark sitting inside a depicted screen. That was
   * never "the reference's logo", so the line never reached it.
   *
   * The t2i path states this about the whole frame; exact mode skips the art
   * director by design, so it has to be stated here too. Same wording on purpose.
   */
  it("claims the WHOLE frame for the advertiser, not just the reference's own mark", () => {
    const out = buildReplicationInstruction({ elements: [], fidelity: "exact" });
    expect(out).toMatch(/every brand name and logo in the frame is this advertiser's own/i);
    // The part that closes the inset specifically.
    expect(out).toMatch(/inside a screen/i);
  });

  // The inspired path already had it via the art director; it must not regress.
  it("keeps the reference's marks out on the inspired path too", () => {
    const out = buildReplicationInstruction({ elements: [], fidelity: "inspired" });
    expect(out).toMatch(/logo, wordmark and watermark/i);
  });

  /**
   * ⚠️ A SUPERLATIVE IS A CLAIM, and the list only named numbers and features.
   * Replicating the Lumi AI reference on 2026-08-15: wordmark swapped to Blot,
   * palette swapped, every panel rewritten — and the strapline under the mark came
   * through word for word as "The world's first fully automated marketing
   * assistant", asserted about Blot. Not a number, so nothing on the list caught
   * it, and it reads like boilerplate so a reviewer skims past it.
   */
  it("refuses to carry over the reference's market-position claims", () => {
    for (const fidelity of ["exact", "inspired"]) {
      expect(buildReplicationInstruction({ elements: [], fidelity }), fidelity)
        .toMatch(/market position \(world's first, number one, the leading, the only\)/i);
    }
  });
});
