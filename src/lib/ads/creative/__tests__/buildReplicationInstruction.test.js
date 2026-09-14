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

  // No elements is a real case, not just a not-throwing case: a SaaS or service
  // business has no product photo and can still say "copy this ad's layout". The
  // instruction must never claim a product image was given when only the
  // reference was sent, or a model told to keep a product it cannot see invents one.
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

  // ── The advertiser's own mark ─────────────────────────────────────────────
  //
  // "Leave out the reference's logo and write the brand name as the user's own"
  // is not enough on its own: the model cannot draw a logo from a text
  // description, so it needs the advertiser's own logo image and an explicit
  // instruction to place it where the reference's mark sat.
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

    // ⚠️ A logo is an element, so a productless replication with a logo has one
    // element, not zero. Keying "nothing to swap in" on a subject role rather than
    // on element count keeps that from pointing the product-swap instruction at a logo.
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
    // Two wrong answers: the inspired free-pose licence ("posed however the
    // composition needs") invites a restage, which is not what exact means; and
    // locking the pose to the supplied photo's own geometry fights "place it
    // where the reference's product sits, at the same scale and angle" when the
    // two don't match. Right answer: design from the photo, pose from the reference.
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
    // The swap is a swap, not a clearing of the hero region — a person, pet, or
    // prop near the reference's product must stay in the frame.
    const out = exact().toLowerCase();
    expect(out).toMatch(/keep every other subject in the reference exactly as it is/);
    expect(out).toMatch(/person, pet, hand, or prop stays/);
    expect(out).toMatch(/same physical relationship to the product/);
  });

  it("drops the inspired-mode wording that invites a new scene", () => {
    // "Imitate its overall look" + "build a new advertising image" is an
    // instruction to make something similar, not to reproduce it exactly.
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
    // Text placement is part of the layout exact mode exists to keep, so every
    // text block must be rewritten in place, not removed.
    for (const args of [{}, { headline: "50% OFF" }]) {
      const out = exact(args).toLowerCase();
      expect(out).toMatch(/keep every other text block in place and rewrite its wording/);
      expect(out).not.toMatch(/remove every piece of text/);
    }
  });

  it("blocks the competitor's brand marks AND every claim they make", () => {
    // Carrying a claim over puts another company's proof on the user's ad as a
    // factual statement about their business, so numeric claims, features, price,
    // and what the reference's product does all have to be named, not just logos.
    for (const args of [{}, { headline: "50% OFF" }]) {
      const out = exact(args).toLowerCase();
      expect(out).toMatch(/leave out the reference's logo and watermark/);
      expect(out).toMatch(/review counts, star ratings, prices, discount figures/);
      expect(out).toMatch(/guarantees, certifications/);
      expect(out).toMatch(/feature promises/);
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

  // ⚠️ The facts are there to write FROM, not to render verbatim — a rewritten
  // block that outgrows the one it replaces reflows the layout exact mode exists
  // to keep.
  it("frames the facts as background rather than as copy to render", () => {
    const out = build("A designer pet pee pad.");
    expect(out).toContain("For background,");
    expect(out).toContain("at the same length as the text it replaces");
  });

  it("holds the length rule even with no facts to give", () => {
    expect(build(null)).toContain("at the same length as the text it replaces");
  });

  // ⚠️ Everything here is joined with a space, so a cut description has to close
  // itself with a full stop or it welds onto the next sentence mid-word.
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

  // ⚠️ Inspired mode keeps none of the reference's text blocks, but the image
  // model still writes new words — and with no facts supplied, it writes them
  // about the only business described to it: the reference's, not the advertiser's.
  // Both fidelities need the facts; they just use them differently.
  it("describes the advertiser in inspired mode too, so the words are about THEM", () => {
    const out = buildReplicationInstruction({
      elements: [], fidelity: "inspired", productFacts: "A designer pet pee pad.",
    });
    expect(out).toMatch(/THIS advertiser sells: A designer pet pee pad\./);
    expect(out).toMatch(/not its business/i);
  });

  // ⚠️ Both paths need the ban. Exact is the worse case: the reference's layout
  // can have a URL slot, and "rewrite every other text block" aims the model at
  // it with nothing true to put there.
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

  // ⚠️ Exact recolours too. Leaving the reference's palette alone is only right
  // when the reference is the advertiser's own ad; when it's a competitor's,
  // which is the common case, keeping their colors is the exact ad-to-landing-page
  // mismatch this work exists to prevent. Structure is what exact preserves; hue
  // is identity.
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
 * ⚠️ What the advertiser actually sells. Replicating without businessType speaks
 * as if every subject were a physical SKU — telling a service business to
 * preserve its "label", or a SaaS ad to keep a dashboard's "materials". This
 * keeps replication's vocabulary agreeing with the businessType-aware art director.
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
   * ⚠️ "Leave out the reference's logo and watermark" names one mark, and a frame
   * can have many — a third-party wordmark inside a depicted screen is not "the
   * reference's logo". The claim has to cover the whole frame. The t2i path states
   * this via the art director; exact mode skips the art director, so it has to be
   * stated here too, in the same wording.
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
   * ⚠️ A superlative is a claim, not just numbers and named features. A carried-over
   * strapline like "the world's first fully automated marketing assistant" reads
   * like boilerplate, so it has to be named explicitly or a reviewer skims past it.
   */
  it("refuses to carry over the reference's market-position claims", () => {
    for (const fidelity of ["exact", "inspired"]) {
      expect(buildReplicationInstruction({ elements: [], fidelity }), fidelity)
        .toMatch(/market position \(world's first, number one, the leading, the only\)/i);
    }
  });
});
