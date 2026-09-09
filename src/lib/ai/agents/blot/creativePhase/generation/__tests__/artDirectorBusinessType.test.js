/**
 * The brief a SaaS company gets must not be the brief a pet-bed company gets.
 *
 * One register menu — written entirely around physical goods, down to examples
 * like "going into the wash" and "folding down" — used to steer EVERY ad. Handed
 * that, a software ad has nowhere to go, so it resolved the only way it could: a
 * photorealistic person looking stressed at a laptop, on every ad, whatever the
 * angle said. The craft floor made it worse by hardcoding "Photorealistic and
 * professionally lit", which is the instruction that produced the stock photo.
 */

import { describe, it, expect } from "vitest";
import { buildArtDirectorPrompt, registerForAdIndex } from "../buildArtDirectorPrompt";
import { registerNamesForBusinessType } from "../businessTypeRegisters";

const base = {
  angle: { label: "Launch in minutes", hook: "Stop waiting on the agency" },
  headline: "Launch in 60 seconds",
};

const briefFor = (industry, hasProductPhoto = true) =>
  buildArtDirectorPrompt({ ...base, business: { industry }, hasProductPhoto });

describe("the register menu follows what the company sells", () => {
  it("offers a SaaS company the interface, not a packshot", () => {
    const brief = briefFor("B2B SaaS analytics platform");
    expect(brief).toContain("interface hero");
    expect(brief).toContain("annotated screen");
    expect(brief).not.toContain("studio packshot");
    expect(brief).not.toContain("going into the wash");
  });

  it("leaves an ecommerce brand exactly as it was", () => {
    const brief = briefFor("Pet supplies ecommerce");
    expect(brief).toContain("studio packshot");
    expect(brief).toContain("in-situ");
    expect(brief).not.toContain("interface hero");
  });

  it("gives a local service the real place and the real person", () => {
    const brief = briefFor("Barber shop");
    expect(brief).toContain("the work being done");
    expect(brief).toContain("the person");
    expect(brief).not.toContain("interface hero");
  });

  it("gives an app the phone, at a readable size", () => {
    const brief = briefFor("Mobile fitness app");
    expect(brief).toContain("phone in frame");
    expect(brief).toContain("screen sequence");
  });

  it("does not hand the ecommerce menu to a business with nothing to photograph", () => {
    // The menu asks for an object that does not exist, which is precisely how
    // every productless ad ended up as the same generic scene.
    const brief = briefFor("", false);
    expect(brief).toContain("interface hero");
    expect(brief).not.toContain("studio packshot");
  });

  it("keeps today's behavior for an unknown business that HAS a photo", () => {
    expect(briefFor("", true)).toContain("studio packshot");
  });
});

describe("the two briefs are genuinely different", () => {
  it("a SaaS brief and an ecommerce brief do not match", () => {
    expect(briefFor("B2B SaaS platform")).not.toEqual(briefFor("Pet supplies ecommerce"));
  });
});

/**
 * ⚠️ CONSTRAINTS ARE INPUTS, NOT A SUFFIX. This is the structural fix behind two real
 * bad ads, both of which obeyed their scene and ignored the rules appended after it:
 *
 *   · the scene said "a clean Meta ads automation dashboard" → the finished ad
 *     carried the Meta wordmark, despite a trailing "no brand name belonging to any
 *     company other than this advertiser".
 *   · the scene asked for a legible dashboard with a chart, three stat tiles and a
 *     notification → the ad rendered all six strings, despite a trailing "show ONE
 *     area of the interface, holding only a few real words".
 *
 * The specific, earlier text wins. So the medium and the no-other-brands rule now
 * shape the scene as it is written.
 */
describe("the craft constraints reach the art director BEFORE it writes", () => {
  it("states the medium in the brief, per business type", () => {
    expect(briefFor("B2B SaaS platform")).toMatch(/\[THE MEDIUM — WRITE THE SHOT TO THIS\]/);
    // ⚠️ The medium is now the TREATMENT, not the subject. It used to assert "real
    // photographic hardware", which is a casting decision that made every software
    // ad a laptop shot regardless of angle.
    expect(briefFor("B2B SaaS platform")).toMatch(/photographed rather than drawn/i);
    // The legibility floor reaches the brief. Widened 2026-08-15 from "an interface
    // shown is ONE area" to whatever carries the text — a printed sheet is not an
    // interface, and one came back at a steep angle in unreadable body copy.
    expect(briefFor("B2B SaaS platform")).toMatch(/whatever carries text faces the reader/i);
    expect(briefFor("Pet supplies ecommerce")).toMatch(/photorealistic and professionally lit/i);
  });

  // ⚠️ THE SCREEN-CROP RULE MUST NOT CAST THE AD. It read "the screen, panel or card
  // IS the subject and fills at least half the frame" and shipped in every SaaS
  // brief, so an ad that had chosen an outcome or type-only was still told a screen
  // was its subject. It fires on a condition now.
  it("makes the tight-crop rule conditional on there BEING an interface", () => {
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/IF this shot shows an interface, frame it TIGHT/);
    expect(brief).not.toMatch(/the screen, panel or card is the subject/i);
    // And says out loud that no device is a legitimate answer.
    expect(brief).toMatch(/no device around it at all is equally good/i);
  });

  /**
   * ⚠️ THE FLAT MOCKUP HAS TO STAY REACHABLE — added 2026-09-08.
   *
   * A drawn device frame (a rounded rectangle with an even bezel, in the ad's palette) is
   * the commonest software ad format there is, and this pipeline forbade it twice over:
   * CRAFT_BY_TYPE said physical things are photographed rather than drawn, and this block
   * asked for "a neutral slab of aluminium or glass", which only describes real hardware.
   * Owner's read: "it can be a real phone or just a design like square that mimics a phone."
   *
   * The failure was invisible because each rule looks correct alone and the ads that came
   * back were still plausible — they just never showed a device the way the category does.
   * So this pins BOTH treatments and the instruction to choose between them, which is the
   * part that stops the model splitting the difference into something vaguely screen-shaped.
   */
  it("offers the drawn mockup and the photographed device as equal treatments", () => {
    const brief = briefFor("B2B SaaS platform");
    expect(brief).toMatch(/FLAT, as a designed mockup/);
    expect(brief).toMatch(/PHOTOGRAPHED, as a neutral slab/);
    expect(brief).toMatch(/and you say which/i);
    // The craft line must not take the permission back one paragraph earlier.
    expect(brief).toMatch(/photographed rather than drawn, screen frames aside/i);
  });

  it("exempts only the screen's frame from the anti-illustration rule", () => {
    // The carve-out is three words wide on purpose: "photographed rather than drawn" is
    // still the only thing holding back the swing to cartoon illustration, and it still
    // governs every other physical thing in the frame.
    const app = briefFor("mobile app");
    expect(app).toMatch(/photographed rather than drawn, phone frames aside/i);
    expect(app).toMatch(/app output stays onscreen/i);
  });

  it("tells the art director the menu is not the limit of what it may do", () => {
    expect(briefFor("B2B SaaS platform")).toMatch(/not the limit of what you may do/i);
  });

  // ⚠️ REPHRASED 2026-08-15. This used to require the brief to NAME the trap —
  // "not even the platform this product works with", plus "a Meta ads dashboard",
  // "a Shopify admin", "a Slack thread" as worked examples. The rule was right and
  // the phrasing leaked: the art director echoed its shape into scenes reading "no
  // readable brand names or logos anywhere", handing an image model that cannot
  // process a negation three competitor names and a prohibition.
  //
  // What has to hold is that the art director is given the VOCABULARY to write
  // instead, at the point the scene is written. That is what actually stops "a Meta
  // ads dashboard" appearing, and it leaves nothing for the scene to prohibit.
  it("gives the art director this advertiser's own vocabulary for every surface", () => {
    const brief = briefFor("B2B SaaS marketing automation");
    expect(brief).toMatch(/EVERY SURFACE IN THE FRAME BELONGS TO THIS ADVERTISER/);
    expect(brief).toMatch(/the product's own campaign panel/);
    expect(brief).toMatch(/its results view/);
    // And it no longer prints a competitor's name for the model to pick up.
    expect(brief).not.toMatch(/Shopify|Slack/);
  });

  it("tells the art director the reader has never heard of this advertiser", () => {
    expect(briefFor("B2B SaaS platform")).toMatch(/NEVER HEARD OF THIS ADVERTISER/);
  });
});

/**
 * A guarantee ad came back saying the same thing FOUR times — a "6-MONTH REFUND / NO
 * QUESTIONS ASKED" burst, a card reading "Guarantee Active: 6 Months", the headline
 * "6-month money-back guarantee", and a "START RISK-FREE" button — and never once
 * said the company's name or what the product does. Two causes, both fixed here.
 */
describe("what is being advertised, and how much text may say it", () => {
  const withText = (over = {}) =>
    buildArtDirectorPrompt({
      angle: { label: "Guarantee", hook: "You can't lose money on this" },
      headline: "6-month money-back guarantee",
      cta: "Start risk-free",
      business: { industry: "Technology & SaaS", name: "Blot" },
      product: { title: "Blot subscription", description: "A chat-based AI agent that runs your Meta ads." },
      hasProductPhoto: false,
      ...over,
    });

  it("names the advertiser and what the product is, with no product photo", () => {
    // `products` upstream is derived from the seed PHOTO, so productless ads used to
    // pass product:null and these lines vanished — the brief knew only the industry.
    const brief = withText();
    expect(brief).toMatch(/Advertiser: Blot/);
    expect(brief).toMatch(/Product: Blot subscription/);
    expect(brief).toMatch(/chat-based AI agent/);
  });

  it("caps the designed ad text at the strings it was given", () => {
    const brief = withText();
    expect(brief).toMatch(/COMPLETE set of designed ad text/i);
    expect(brief).toMatch(/do not restate the headline's idea in a second piece of type/i);
    expect(brief).toMatch(/badge, burst, sticker, banner, caption or label of your own/i);
  });

  it("points the scene's own words at showing what the product does", () => {
    const brief = withText();
    expect(brief).toMatch(/Words that belong to the SCENE/);
    expect(brief).toMatch(/never let them echo the headline/i);
  });

  it("leaves the no-text-at-all contract alone", () => {
    const brief = buildArtDirectorPrompt({ angle: { label: "x" }, business: { industry: "Pet supplies" } });
    expect(brief).toMatch(/carries NO text in the image/);
    expect(brief).not.toMatch(/COMPLETE set of designed ad text/i);
  });
});

/**
 * The menu being right was only half the job. The ROTATION that tells each ad which
 * shot to start from was hardcoded to the ecommerce names, so a SaaS ad was shown
 * the software menu and then told 'your slot is "problem moment", so start there' —
 * a register that appears nowhere on its list. The rotation won, and every software
 * set came back as the first two ecommerce registers: ad 0 a person overwhelmed at a
 * cluttered desk, ad 1 a before/after split. Regardless of the angle.
 */
describe("the assigned starting shot comes from the same menu", () => {
  it("assigns a SaaS ad a register that is actually on the SaaS menu", () => {
    const saasNames = registerNamesForBusinessType("saas");
    for (let i = 0; i < 6; i++) {
      expect(saasNames).toContain(registerForAdIndex(i, "saas"));
    }
  });

  it("never assigns a software ad the two ecommerce shots that used to swallow every set", () => {
    for (let i = 0; i < 12; i++) {
      expect(registerForAdIndex(i, "saas")).not.toBe("problem moment");
      expect(registerForAdIndex(i, "saas")).not.toBe("before / after");
    }
  });

  it("puts the assigned register inside the brief it belongs to", () => {
    const assigned = registerForAdIndex(0, "saas");
    const brief = buildArtDirectorPrompt({
      ...base,
      business: { industry: "B2B SaaS platform" },
      assignedRegister: assigned,
    });
    expect(brief).toContain(assigned);
    expect(brief).toMatch(/so start there/);
  });

  it("keeps every other business type on its own vocabulary", () => {
    for (const type of ["ecommerce", "app", "local_service"]) {
      const names = registerNamesForBusinessType(type);
      for (let i = 0; i < 6; i++) expect(names).toContain(registerForAdIndex(i, type));
    }
  });

  it("still spreads consecutive ads across different shots", () => {
    const seen = [0, 1, 2].map((i) => registerForAdIndex(i, "saas"));
    expect(new Set(seen).size).toBe(3);
  });

  it("degrades to ecommerce rather than crashing when a caller passes no type", () => {
    expect(registerForAdIndex(0)).toBe("problem moment");
  });
});

/**
 * ⚠️ THE SUBJECT IS [THE MEDIUM]'S CALL, NOT THE SITUATION'S.
 *
 * Dogfooded 2026-08-11: every productless (SaaS) ad came back as a person at a
 * cluttered desk with a laptop screen too small to read — the ad argued nothing and
 * showed nothing. Two causes, both ordering problems:
 *   1. This opening listed "the person, the moment, the place, the before-and-after"
 *      FIRST and only then deferred to [THE MEDIUM]. Listing a situation first reads
 *      as permission to make it the subject.
 *   2. artDirectAd then PREPENDED a second subject rule to the finished scene, in the
 *      highest-weight position, saying that situation is the subject. Deleted.
 */
describe("productless brief — what the subject is", () => {
  const brief = () => buildArtDirectorPrompt({ hasProductPhoto: false });

  it("makes the medium's subject non-negotiable", () => {
    expect(brief()).toMatch(/\[THE MEDIUM\] below names what the SUBJECT has to be/);
    expect(brief()).toMatch(/not negotiable/);
  });

  it("demotes the situation to the setting, not an alternative subject", () => {
    expect(brief()).toMatch(/is the setting you place that subject in/);
    expect(brief()).toMatch(/never a replacement for it/);
  });

  it("names the exact inversion to avoid", () => {
    expect(brief()).toMatch(/person at the centre and the thing being sold in the background/);
  });
});

/**
 * ⚠️ INVENTED INTERFACE CONTENT — the two defects that make an ad unrunnable.
 *
 * Dogfooded 2026-08-11: a campaign ad rendered "ROAS 4.1x, Spend $1,240, Revenue
 * $5,084" (performance numbers nobody supplied, shown as the advertiser's real
 * results — a Meta policy problem, not a styling nit) and "Comi-on campaign" twice
 * (image models garble invented strings, and gibberish in the picture kills the ad).
 * Both shrink by asking for fewer, defensible strings and no unsupplied figures.
 */
describe("depicted interface content", () => {
  const brief = () => buildArtDirectorPrompt({ hasProductPhoto: false });

  it("allows only the advertiser's own numbers in the panel", () => {
    expect(brief()).toMatch(/the numbers in the frame are the advertiser's own/);
  });

  // ⚠️ REVERSES the 2026-08-11 call, on the owner's instruction 2026-08-13. The old
  // wording permitted "an illustrative one, kept modest and believable" and dogfooding
  // cashed that permission in: a money-back ad rendered "$4,840 recovered" for a
  // business that has never run an ad. The art director was obeying, not misbehaving,
  // so the permission had to go rather than the instruction get firmer.
  it("no longer offers an invented figure as an option", () => {
    expect(brief()).not.toMatch(/illustrative/i);
    expect(brief()).not.toMatch(/may show an illustrative one/);
  });

  // ⚠️ Stated as what to draw — and it took two goes. The previous wording, "shows
  // its labels and states WITHOUT ANY", is itself a negation, and the art director
  // converted it into a scene reading "No figures, no percentages" while a guarantee
  // ad in the same batch still rendered "94%". It summoned the thing AND failed to
  // prevent it, so the rule now lists what the interface does carry.
  it("says what an interface shows when no real figure exists", () => {
    expect(brief()).toMatch(/the interface speaks in words and shapes instead/);
    expect(brief()).toMatch(/bars carry the meaning by their height/);
    expect(brief()).not.toMatch(/without any/);
  });

  it("puts the advertiser's real price in the facts so there is a number to prefer", () => {
    const withPrice = buildArtDirectorPrompt({
      hasProductPhoto: false,
      product: { title: "blot sub", price_cents: 5900 },
    });
    expect(withPrice).toMatch(/Price: \$59\b/);
  });

  it("omits the price line rather than printing a fake zero", () => {
    expect(buildArtDirectorPrompt({ hasProductPhoto: false, product: { title: "x", price_cents: 0 } }))
      .not.toMatch(/Price:/);
    expect(buildArtDirectorPrompt({ hasProductPhoto: false, product: { title: "x" } }))
      .not.toMatch(/Price:/);
  });

  it("writes a whole-dollar price the way an ad does", () => {
    expect(buildArtDirectorPrompt({ hasProductPhoto: false, product: { price_cents: 5900 } }))
      .toMatch(/Price: \$59\b/);
    expect(buildArtDirectorPrompt({ hasProductPhoto: false, product: { price_cents: 5950 } }))
      .toMatch(/Price: \$59\.50/);
  });

  // ⚠️ ANOTHER COMPANY'S TRADEMARK, WRITTEN BY US. Dogfooded 2026-08-13: three
  // campaign briefs opened with the words "A MacBook laptop" and the ad that shipped
  // had "MacBook Pro" legible on the bezel — Apple's mark, rendered as a product
  // shot, in an ad about to take real budget. The render tail already forbids other
  // companies' marks IN the frame; it never bound the art director's choice of
  // SUBJECT. Naming the generic thing to draw is the fix.
  it("asks for unbranded hardware on the screen-led business types", () => {
    const saas = buildArtDirectorPrompt({ hasProductPhoto: false, business: { industry: "SaaS" } });
    expect(saas).toMatch(/unbranded, generic one/);
    expect(saas).toMatch(/blank lid and a blank bezel/);
    // ⚠️ "rather than by any maker" IS GONE, AND ITS JOB IS DONE POSITIVELY NOW. The old
    // line redirected away from naming Apple by mentioning makers, which is the exact
    // construction this file warns about everywhere else. Describing the object by its
    // shape and finish specifies it completely and leaves no maker in the sentence at all.
    expect(saas).toMatch(/described by its shape and finish/);
    expect(saas).not.toMatch(/macbook|iphone/i);
  });

  it("caps the interface strings, naming the misspelling risk", () => {
    expect(brief()).toMatch(/at most FOUR short strings/);
    expect(brief()).toMatch(/misspelled word in the picture makes the ad unusable/);
  });

  // Positive phrasing only: naming the metrics again would summon them.
  it("never names a metric it does not want drawn", () => {
    for (const summoned of [/\bROAS\b/, /\bCPA\b/, /revenue/i]) {
      expect(brief()).not.toMatch(summoned);
    }
  });
});

/**
 * ⚠️ SIGN THE AD, SMALL. Every generated ad went out unbranded — only the replication
 * carried a mark, inherited from the reference. For a business nobody has heard of, an
 * unsigned ad spends its impression teaching them nothing to come back to. The failure
 * mode in the other direction is a logo big enough to look like the subject, so the
 * words "small", "corner" and "not the subject" are the load-bearing part.
 */
describe("the advertiser's mark", () => {
  it("is absent when there is nothing to sign with", () => {
    expect(buildArtDirectorPrompt({})).not.toMatch(/ADVERTISER'S MARK/);
  });

  it("names the LAST image as the logo when artwork is attached", () => {
    const b = buildArtDirectorPrompt({ brandMark: { name: "Blot", hasArtwork: true } });
    expect(b).toMatch(/LAST image attached is this advertiser's own logo for Blot/);
    expect(b).toMatch(/reproduced exactly as given/);
  });

  it("falls back to the name as plain type when there is no artwork", () => {
    const b = buildArtDirectorPrompt({ brandMark: { name: "Blot", hasArtwork: false } });
    expect(b).toMatch(/small in one corner as plain clean type/);
    expect(b).not.toMatch(/LAST image attached/);
  });

  it("keeps it small and out of the way in both modes", () => {
    for (const hasArtwork of [true, false]) {
      const b = buildArtDirectorPrompt({ brandMark: { name: "Blot", hasArtwork } });
      expect(b).toMatch(/small in one corner/);
      // ⚠️ Was /not the subject|never becomes the subject/ — three negations in two
      // sentences, echoed back in scenes as "a quiet brand signature, not competing
      // with anything". Size and placement are all it ever meant, so that is what it
      // says and what this checks.
      expect(b).toMatch(/sits in the margin|sits quietly in the margin/);
    }
  });

  // The text budget declares itself "the COMPLETE set of designed ad text", so without
  // an explicit exemption that budget reads as forbidding the mark.
  it("exempts itself from the text budget out loud", () => {
    const b = buildArtDirectorPrompt({ brandMark: { name: "Blot", hasArtwork: true }, headline: "Fire your agency" });
    expect(b).toMatch(/in ADDITION to the text budget/);
  });
});

/**
 * ⚠️ CROP IN. The registers already said "cropped close" and an ad still came back as a
 * laptop sitting small on a desk with its interface unreadable at feed size — a picture
 * of a computer rather than an ad. "Close" is a preference; half the frame is a spec.
 */
describe("the interface crop", () => {
  it("gives software a concrete fraction of the frame", () => {
    const b = buildArtDirectorPrompt({ hasProductPhoto: false, business: { industry: "SaaS" } });
    expect(b).toMatch(/fills at least half the frame/);
    expect(b).toMatch(/readable on a phone/);
  });

  // ⚠️ RENAMED AND REVERSED 2026-08-15. It used to require the brief to NAME the
  // failure — "a picture of a computer rather than an ad for this product" — which
  // is a good diagnosis written as a thing to avoid, and the scenes echoed it back
  // as "No device body is visible", "no room or desk". The SIZE SPEC is the half
  // that fixed "screen too small to read", so it carries the rule alone now.
  it("specifies the crop as a fraction of the frame, not as a failure to avoid", () => {
    const b = buildArtDirectorPrompt({ hasProductPhoto: false, business: { industry: "SaaS" } });
    expect(b).toMatch(/fills at least half the frame/);
    expect(b).not.toMatch(/picture of a computer/);
  });

  it("does NOT impose it on a physical product, where the whole object is the shot", () => {
    const b = buildArtDirectorPrompt({ hasProductPhoto: true, business: { industry: "Pet supplies" } });
    expect(b).not.toMatch(/fills at least half the frame/);
  });
});

/**
 * ⚠️ INCIDENTAL SURFACES CARRY NO WORDS. Small background lettering is exactly where the
 * model misspells, which makes a paid ad unusable over a detail nobody asked for. Two
 * observed failures: an appliance panel reading "WRSH CORPLETE", and a styled living room
 * with garbled book spines on the credenza. The first fix covered SCREENS only and the book
 * spines walked straight through it, so the rule now names the three things allowed to carry
 * words and blanks every other surface.
 */
describe("incidental background lettering", () => {
  it("tells every business type to leave it off", () => {
    for (const industry of ["Pet supplies ecommerce", "B2B SaaS platform", "Barber shop"]) {
      const b = buildArtDirectorPrompt({ business: { industry } });
      expect(b).toMatch(/drawn blank, textured, or turned away/);
    }
  });

  it("says where words DO belong, rather than only what to leave out", () => {
    const b = buildArtDirectorPrompt({ business: { industry: "Pet supplies ecommerce" } });
    expect(b).toMatch(/Words in the frame belong to three things only/);
  });

  // The screen case that prompted the original rule must survive the widening.
  it("still covers screens and panels, not just the new surfaces", () => {
    const b = buildArtDirectorPrompt({ business: { industry: "Pet supplies ecommerce" } });
    expect(b).toMatch(/appliance panel is dark/);
  });

  // The regression that motivated the rewrite: a book spine is a lettered surface too.
  it("covers book spines, the surface the screens-only rule missed", () => {
    const b = buildArtDirectorPrompt({ business: { industry: "Pet supplies ecommerce" } });
    expect(b).toMatch(/book spine is a band of colour/);
  });
});
