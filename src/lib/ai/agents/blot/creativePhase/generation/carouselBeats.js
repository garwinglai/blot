/**
 * The carousel's ARGUMENT BEATS — what each card has to DO, not where to put the
 * camera.
 *
 * ⚠️ WHY THE OLD LIST PRODUCED THE SAME PICTURE THREE TIMES. Cards were assigned
 * from one hardcoded sequence — hero shot of the product, close-up of a feature,
 * the product in use, the payoff, the product with its packaging. Two things were
 * wrong with it and both showed up the moment anyone looked at the output.
 *
 * It sequenced CAMERA POSITIONS. Wide, close, wide. A camera move is not an
 * argument, so a reader who swipes learns nothing on card 2 that card 1 did not
 * already tell them. Dogfooded 2026-08-17 across all three business types: the
 * NomoHaus set was one bed in one empty room with the camera pulling back; the
 * Blot set was the SAME split-screen comparison rendered three times, differing
 * only in the font on one side; the Lolliday set was wide table, close flowers,
 * wide table again.
 *
 * And it assumed a physical product. With nothing separate to stage, "hero shot
 * of the product" and "the product in real-world use" collapse into the same
 * picture, which is exactly what a service business got. For software, "the
 * product shown with its packaging" means nothing at all. Carousels were also the
 * one format that switched the business-type menu OFF (generateOneCreative's
 * `assignedRegister: cardScene ? null : …`), so this list was the whole
 * vocabulary for every business Blot serves.
 *
 * ## What a carousel is actually for
 *
 * Every source agrees, and none of them talk about camera distance. Meta's own
 * guidance is that the format exists to "highlight different products, showcase
 * specific details about one product, or tell a story about your brand that
 * develops across each carousel card", and that a sequential story means opting
 * out of automatic card reordering. The teardowns are more specific: card 1 is
 * the hook and has to stop the scroll, middle cards each advance ONE point, and
 * the last card closes with the offer and the ask. The B2B SaaS structure that
 * recurs is pain → solution → proof → CTA.
 *
 * Research 2026-08-17: facebook.com/business/ads/carousel-ad-format (Meta's own);
 * adligator.com "Facebook Carousel Ads Optimization: Card Sequencing";
 * cinerads.com "Meta Ads Creative Best Practices 2026"; aimers.io "LinkedIn
 * Carousel Ads Guide for SaaS"; saashero.net "B2B SaaS Ad Design Best Practices";
 * rapid-ads.com on cross-card consistency.
 *
 * ## A MENU, PICKED BY BLOT — not a rotation
 *
 * The old list was applied positionally, so every carousel on the platform ran
 * the same three beats in the same order regardless of what the ad argued or who
 * it spoke to. A hardcoded sequence of beats would be the same mistake wearing
 * better clothes.
 *
 * So this is a menu and Blot chooses from it per angle, the same contract the
 * shot registers already have: the model is offered the vocabulary, its pick is
 * validated against the menu that this business can actually reach, and an
 * invalid or missing pick falls back deterministically rather than failing. What
 * beats suit "still losing money on Meta ads" is a judgment about the argument,
 * and judgment belongs to the model with the facts in front of it.
 *
 * Each beat carries TWO things, because the repeated headline had the same root
 * cause as the repeated picture: every card was handed the same angle and hook,
 * so both the type in the frame and the card's own headline came back as three
 * paraphrases of one line. `scene` is what the picture shows, `argument` is what
 * that card's line has to DO. They travel together or the set repeats itself.
 */

/**
 * ⚠️ GATED, like the testimonial register. A proof card is only worth the slot
 * when there is something real to put in it — a customer's actual words, a number
 * the business actually has. Invented proof is the one failure here that is worse
 * than a dull carousel, so the beat leaves the menu entirely when nothing backs
 * it (see canQuoteCustomer / resolveReviewProof).
 */
export const GATED_BEATS = new Set(["proof"]);

/**
 * The vocabulary. `argument` is universal — a beat is a move in an argument, and
 * "answer the objection" means the same thing whatever the company sells. `scene`
 * is per business type, because HOW you shoot that move is exactly what differs,
 * and getting this split wrong is what produced a menu that only worked for
 * physical goods.
 */
export const BEATS = {
  hook: {
    argument:
      "Stop the scroll. This card's line is the sharpest statement of what this ad argues — "
      + "the reason a stranger looks up. It never explains, and nothing later repeats it.",
    scene: {
      ecommerce: "the single most arresting frame of the product, staged so the angle's claim is visible in one glance",
      saas: "one bold claim set large over a brand-coloured field, or a single readable screen making the claim obvious",
      app: "the app open on a phone at the moment it does the thing this angle promises",
      local_service: "the most striking finished result of this work, shot the way a customer would want to show it off",
    },
  },
  problem: {
    argument:
      "Name what life looks like WITHOUT this. One concrete situation the reader recognises, "
      + "in their words, not the product's. This card does not mention the product's features.",
    scene: {
      ecommerce: "the situation the buyer is stuck in, with the old or failing thing in frame and no product rescue yet",
      saas: "the mess this replaces — the tabs, the spreadsheet, the manual work, made legible rather than atmospheric",
      app: "the moment of friction this app removes, on a phone or in the room where it happens",
      local_service: "the disappointing version people settle for, honest rather than exaggerated",
    },
  },
  solution: {
    argument:
      "Show the thing doing its job. One sentence on what actually happens now, concrete "
      + "enough that the reader can picture the change.",
    scene: {
      ecommerce: "the product mid-use, doing the specific job the problem card just described",
      saas: "the interface at the moment it does the work, one screen, big enough to read",
      app: "the app's key screen mid-task, the action visibly in progress",
      local_service: "the work being done, hands and craft in frame rather than a finished static shot",
    },
  },
  detail: {
    argument:
      "One mechanism, close. The single detail that makes the claim believable — a material, "
      + "a control, a finish. Name that one thing and nothing else.",
    scene: {
      ecommerce: "a close crop on the one feature that carries the claim — the seam, the zip, the texture",
      saas: "one card, panel or control from the interface, cropped close and annotated at most twice",
      app: "one screen element close up, at the size a thumb interacts with it",
      local_service: "a close crop on the craft detail a customer would not get elsewhere",
    },
  },
  proof: {
    argument:
      "Evidence, and only real evidence. A customer's exact words or a number this business "
      + "actually has. Never invent, never round up, never paraphrase a quote — the specific "
      + "detail IS the argument and a generic compliment is not worth the card.",
    scene: {
      ecommerce: "one real customer quote set as the card's main type, their name beneath, the product small in a corner",
      saas: "one real number set large with the smallest possible label saying what it measures",
      app: "one real rating or customer line set large, the app small beneath it",
      local_service: "one real customer quote set large over their actual event or job",
    },
  },
  use_case: {
    argument:
      "Who exactly this is for, and when. One specific person in one specific moment — "
      + "specificity is the whole point, and 'anyone, anytime' wastes the card.",
    scene: {
      ecommerce: "the product in a real room belonging to a specific kind of person, styled as their life not a studio",
      saas: "the role who lives in this tool, and the moment in their week it earns its keep",
      app: "the app in the hand, in the real place it gets opened",
      local_service: "the specific occasion this service is booked for, at its best moment",
    },
  },
  objection: {
    argument:
      "The reason they would say no, answered head on. Say the doubt out loud in the line, "
      + "then settle it. Ducking it is what makes the card worthless.",
    scene: {
      ecommerce: "the thing they fear (the mess, the wear, the wash) shown surviving, or a before and after against it",
      saas: "the switching cost answered — the migration, the setup, the learning curve, shown as small",
      app: "the friction they expect, shown as already handled",
      local_service: "the worry answered in the frame — the cost, the mess, the reliability",
    },
  },
  range: {
    argument:
      "The choice on offer. What the options are and how someone picks between them. Only "
      + "worth a card when there genuinely is more than one thing to choose.",
    scene: {
      ecommerce: "the variants together in one frame, clearly distinguishable, so the choice is readable at a glance",
      saas: "the plans or the surfaces it covers, laid out so the difference between them is obvious",
      app: "the handful of screens that show the app's real span",
      local_service: "the range of jobs this business takes on, in one composed frame",
    },
  },
  close: {
    argument:
      "The ask. What to do next and what they get for doing it. This is the only card that "
      + "carries the offer and the call to action, and it earns the last slot.",
    scene: {
      ecommerce: "the product with the offer stated plainly and the action named, clean and uncrowded",
      saas: "the offer as type on brand colour with the action named, no interface competing with it",
      app: "the install or the first screen, with the action named",
      local_service: "the booking step made obvious, over the work at its most appealing",
    },
  },
};

export const ALL_BEAT_NAMES = Object.keys(BEATS);

/**
 * The beats this business can actually reach.
 *
 * ⚠️ THE SCHEMA IS BUILT BEFORE THE BUSINESS IS KNOWN, which is why the model is
 * offered every name and the pick is checked here — the same arrangement the shot
 * registers use, and for the same reason. Offering too much and validating is
 * safe; offering nothing and dealing slots positionally is what produced one
 * sequence for every advertiser on the platform.
 */
export function beatsForBusinessType(type, { allowProof = true } = {}) {
  return ALL_BEAT_NAMES.filter((name) => {
    if (!allowProof && GATED_BEATS.has(name)) return false;
    return !!BEATS[name]?.scene?.[type] || !!BEATS[name]?.scene?.ecommerce;
  });
}

/**
 * The fallback order, used when Blot picks nothing usable.
 *
 * ⚠️ NOT THE OLD ROTATION IN NEW WORDING. It is the structure every source names
 * — hook, then the point, then the close — so a carousel that falls back still
 * argues something. `proof` is deliberately absent: the fallback runs precisely
 * when nothing is known, and that is when an unbacked proof card is likeliest.
 */
const FALLBACK_SEQUENCE = ["hook", "problem", "solution", "detail", "use_case", "close"];

/**
 * Turn Blot's pick into the ordered beats this carousel will actually run.
 *
 * Rules, in order, and all of them exist to protect the SET rather than any one
 * card: names must be real and reachable; a beat is never used twice (a repeated
 * beat is a repeated card, which is the whole bug); the first card is a hook
 * because a carousel nobody swipes has no second card; the last is the close when
 * there is room, because the offer belongs where the argument lands.
 *
 * @param {Object} args
 * @param {string[]} [args.chosen] — Blot's picked beat names, in order
 * @param {string} args.businessType
 * @param {number} args.cardCount
 * @param {boolean} [args.allowProof]
 * @returns {Array<{name: string, scene: string, argument: string}>}
 */
export function resolveBeatSequence({ chosen, businessType, cardCount, allowProof = true }) {
  const available = new Set(beatsForBusinessType(businessType, { allowProof }));

  const picked = [];
  for (const raw of Array.isArray(chosen) ? chosen : []) {
    const name = typeof raw === "string" ? raw.trim().toLowerCase() : "";
    if (!available.has(name) || picked.includes(name)) continue;
    picked.push(name);
  }

  // Top up from the fallback order when Blot named too few, so a short pick
  // degrades to a shorter argument rather than to repeated cards.
  for (const name of FALLBACK_SEQUENCE) {
    if (picked.length >= cardCount) break;
    if (available.has(name) && !picked.includes(name)) picked.push(name);
  }

  let seq = picked.slice(0, cardCount);

  // Card 1 opens. If Blot led with something else and `hook` is unused, lead with
  // it; otherwise leave their order alone rather than shuffling an argument we
  // did not write.
  if (seq.length > 1 && seq[0] !== "hook" && !seq.includes("hook") && available.has("hook")) {
    seq = ["hook", ...seq.slice(0, cardCount - 1)];
  }

  // The close earns the last slot. Only moved, never inserted over a beat Blot
  // chose deliberately.
  const closeAt = seq.indexOf("close");
  if (closeAt !== -1 && closeAt !== seq.length - 1) {
    seq = [...seq.slice(0, closeAt), ...seq.slice(closeAt + 1), "close"];
  }

  return seq.map((name) => ({
    name,
    scene: BEATS[name].scene[businessType] || BEATS[name].scene.ecommerce,
    argument: BEATS[name].argument,
  }));
}
