/**
 * What a competitive set adds up to, counted from the rows that store it.
 *
 * ⚠️ ARITHMETIC ONLY. Every finding here is a count over ads printed on the same
 * page, so a reader can check any one of them against the cards. The model's
 * judgment already has a home — `proven_pattern`, written from `winners` — and
 * it is marked `read` rather than `counted` precisely so a planner downstream
 * can weight it differently. Nothing in this file guesses.
 *
 * ⚠️ AND THE ABSENCES ARE THE POINT. "Four of five rivals lead on price" is
 * interesting; "none of twenty-one ads states a price, a discount or a
 * guarantee" is the one an owner can act on this week, and it is invisible to
 * any shape that only records what IS there. Measured on a live three-rival set:
 * 21 ads, zero offers, and the old report rendered that as nothing at all.
 *
 * ⚠️ TWO DIFFERENT DENOMINATORS, DELIBERATELY. Format and cadence count EVERY
 * stored ad, because a date and a media type are known for all of them. Angles
 * and offers count only the ads that were TAGGED, because tagging is paid for
 * per ad and only the displayed slice gets it — counting a null label as "no
 * offer" across an untagged library would invent a finding.
 *
 * ⚠️ A FINDING THAT GENERALIZES OVER "THE SET" NEEDS A SET. A live run returned
 * ONE advertiser out of 71 and this file happily reported "not one rival has
 * tested the rest" and "untouched by the whole set" — about one company. Every
 * claim phrased across rivals now needs MIN_RIVALS_TO_GENERALIZE, and angle
 * convergence needs three (see angleSplit). One advertiser is not a market, and
 * the honest output for that run is the sample_limit finding alone.
 *
 * ⚠️ A RATIO OF 1.0 IS NOT A FINDING, IT IS A DESCRIPTION OF THE WINDOW. The
 * same run printed "27 new ads in 90 days · 27 of 27", which says only that
 * everything we could see is recent. What it actually meant — nothing this
 * rival runs has survived a fatigue cycle — is the strongest thing on the page,
 * and it is a durability fact rather than a pace one. See durability_gap.
 */

import { angleMatrix, angleSplit } from "./angleMatrix";

/** Offer kinds that are terms of a deal, as opposed to claims about the seller. */
const COMMERCIAL_KINDS = ["discount", "price", "guarantee", "deadline", "free_shipping", "bundle"];

/**
 * ⚠️ TWO SPELLINGS, BECAUSE ONE OF THEM SITS AFTER "No". Carrying the article in
 * a single map produced the label "No a guarantee, a deadline, free shipping or
 * a bundle" on the first end-to-end render. The label is a headline and wants
 * the bare noun; only the sentence underneath wants the article.
 */
const NAMES = {
  discount: "discount",
  price: "price",
  guarantee: "guarantee",
  deadline: "deadline",
  free_shipping: "free shipping",
  bundle: "bundle",
};

const A_NAMES = {
  ...NAMES,
  discount: "a discount",
  price: "a price",
  guarantee: "a guarantee",
  deadline: "a deadline",
  bundle: "a bundle",
};

const FORMATS = { video: "video", image: "static images", carousel: "carousels" };

/**
 * ⚠️ THE FLOOR FOR ANY CLAIM ABOUT "THE SET". Two rivals is the smallest number
 * where "nobody does this" describes a market rather than one company's taste.
 * Convergence needs more than that again — MIN_RIVALS_FOR_CONVERGENCE.
 */
const MIN_RIVALS_TO_GENERALIZE = 2;

/** Where competitorStats and slateScale both put the fatigue line. */
const PROVEN_DAYS = 90;

/** Ads carrying at least one model-assigned label. Tagging is the display slice. */
const tagged = (ads) => ads.filter((a) => a.angle || a.hook || a.offer || a.offer_kinds?.length);

/** English list, because "discount, price and guarantee" beats an array in a sentence. */
function list(items) {
  if (items.length <= 1) return items[0] || "";
  return `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`;
}

/**
 * @param {Array} brands — competitor_research_brands rows (kept only)
 * @param {Array} ads — competitor_research_ads rows for those brands
 * @param {Object} [opts]
 * @param {number} [opts.candidatesFound] — advertisers the search turned up before the gates
 * @returns {Array} findings rows, minus run_id and user_id
 */
export function deriveFindings(brands = [], ads = [], { candidatesFound = null } = {}) {
  const out = [];
  const kept = (brands || []).filter((b) => b.status !== "discarded");
  const all = Array.isArray(ads) ? ads : [];
  if (!kept.length || !all.length) return out;

  const add = (row) => out.push({ ...row, evidence_kind: "counted", position: out.length });

  // ── Format ────────────────────────────────────────────────────────────────
  // ⚠️ ONLY WHEN THE SET IS BIG ENOUGH TO MEAN SOMETHING. "Nobody runs video"
  // off three ads is a coincidence with a headline, and off one advertiser it
  // is that company's house style rather than anything about the category.
  if (all.length >= 5 && kept.length >= MIN_RIVALS_TO_GENERALIZE) {
    const counts = { video: 0, image: 0, carousel: 0 };
    for (const a of all) if (counts[a.media_type] !== undefined) counts[a.media_type] += 1;
    const missing = Object.keys(counts).filter((k) => counts[k] === 0);
    if (missing.length && missing.length < 3) {
      add({
        kind: "format_gap",
        label: `No ${list(missing.map((m) => FORMATS[m]))}`,
        detail: `Every ad in this set is ${list(
          Object.keys(counts).filter((k) => counts[k]).map((k) => FORMATS[k]),
        )}. Not one rival has tested the rest.`,
        applies_to: null,
        numerator: 0,
        denominator: all.length,
      });
    }
  }

  // ── Offers ────────────────────────────────────────────────────────────────
  /**
   * ⚠️ AND THE TAGGED ADS HAVE TO COME FROM MORE THAN ONE RIVAL. Three tagged
   * ads is a big enough sample to say "no offer here" only if it is not three
   * ads by the same advertiser — the live one-rival run reported "untouched by
   * the whole set · 1 of 5" about five ads from one company.
   */
  const labelled = tagged(all);
  const offerRivals = new Set(labelled.map((a) => a.brand_id)).size;
  if (labelled.length >= 3 && offerRivals >= MIN_RIVALS_TO_GENERALIZE) {
    const seen = new Set(labelled.flatMap((a) => a.offer_kinds || []));
    const absent = COMMERCIAL_KINDS.filter((k) => !seen.has(k));
    // Every commercial term missing is one finding, not six.
    if (absent.length === COMMERCIAL_KINDS.length) {
      add({
        kind: "offer_gap",
        label: "Nobody sells on terms",
        detail: `Not one of these ads names ${list(COMMERCIAL_KINDS.slice(0, 3).map((k) => A_NAMES[k]))}. `
          + "The category competes on claims about itself, so an offer would be the only one on screen.",
        applies_to: null,
        numerator: 0,
        denominator: labelled.length,
      });
    } else if (absent.length) {
      const withOffer = labelled.filter((a) => (a.offer_kinds || []).some((k) => COMMERCIAL_KINDS.includes(k)));
      add({
        kind: "offer_gap",
        label: `No ${list(absent.map((k) => NAMES[k]))}`,
        detail: "Untouched by the whole set, while the rest of the offer ladder is contested.",
        applies_to: null,
        numerator: withOffer.length,
        denominator: labelled.length,
      });
    }
  }

  // ── Angles ────────────────────────────────────────────────────────────────
  // angleMatrix reads `angle` off each brand's ads, so it wants the nested shape.
  const byBrand = kept.map((b) => ({
    page_name: b.page_name,
    ads: all.filter((a) => a.brand_id === b.id),
  }));
  const matrix = angleMatrix(byBrand);
  if (matrix.length) {
    const { crowded, lonely } = angleSplit(matrix, kept.length);
    for (const a of crowded) {
      add({
        kind: "angle_crowded",
        label: a.name,
        detail: "Most of the set already leads here, so you would be bidding against them on the same claim.",
        applies_to: null,
        numerator: a.brands.length,
        denominator: kept.length,
      });
    }
    for (const a of lonely) {
      add({
        kind: "angle_single",
        label: a.name,
        detail: "One rival is alone on this. That can mean an opening or a dead end, and these ads cannot tell you which.",
        applies_to: null,
        numerator: 1,
        denominator: kept.length,
      });
    }
  }

  // ── Durability and cadence ────────────────────────────────────────────────
  /**
   * ⚠️ THE SAME TWO NUMBERS SAY DIFFERENT THINGS, AND WHICH ONE IS THE FINDING
   * DEPENDS ON THE SPLIT. `fresh` is how many ads launched inside the fatigue
   * window; `all.length - fresh` is how many have survived it. When some of
   * each exist, the interesting number is the pace. When NONE have survived,
   * pace is a tautology — "27 new ads in 90 days · 27 of 27" — and the real
   * finding is that this set has proved nothing, which is also the reason the
   * timeline's proven zone is empty.
   */
  const cutoff = new Date(Date.now() - PROVEN_DAYS * 86400000).toISOString().slice(0, 10);
  const fresh = all.filter((a) => String(a.started_on) >= cutoff);
  const survived = all.length - fresh.length;

  if (!survived) {
    add({
      kind: "durability_gap",
      label: `Nothing here has run past ${PROVEN_DAYS} days`,
      detail: `Every one of these ${all.length} ads launched inside the last three months, so `
        + "not one of them has survived a fatigue cycle. Either the set refreshes everything at "
        + "once, or its older winners were switched off and left the Ad Library. Both mean the "
        + "same thing for you: there is no proven message here to copy.",
      applies_to: null,
      numerator: 0,
      denominator: all.length,
    });
  } else {
    // ⚠️ THE NUMBER THAT SIZES A CREATIVE BUDGET. How many ads the set has
    // launched in the last quarter says how fast an owner has to ship to keep
    // up, and it is only computable because the unshown library is stored now.
    add({
      kind: "cadence",
      label: fresh.length
        ? `${fresh.length} new ad${fresh.length === 1 ? "" : "s"} in 90 days`
        : "No new ads in 90 days",
      detail: fresh.length
        ? `Across ${kept.length} rival${kept.length === 1 ? "" : "s"}, while ${survived} `
          + `${survived === 1 ? "ad has" : "ads have"} run longer than that. `
          + "The new ones are the pace you would be matching."
        : "The whole set is running creative it launched over three months ago.",
      applies_to: null,
      numerator: fresh.length,
      denominator: all.length,
    });
  }

  // ── Sample ────────────────────────────────────────────────────────────────
  // ⚠️ ALWAYS, AND LAST. Every finding above is only as good as the set it was
  // counted over, and a reader who cannot see how thin that set is will trust a
  // count of three the way they would trust a count of thirty.
  if (Number.isInteger(candidatesFound) && candidatesFound > 0) {
    /**
     * ⚠️ ONE RIVAL HAS TO SAY SO IN WORDS. "1 of 71 advertisers" is the honest
     * number and a reader still skims past it as a footnote — the live run that
     * produced it had every other finding suppressed and this line was the only
     * thing left standing. If the set is a single company, the report's job is
     * to say that this is one company's playbook, not the market's.
     */
    const one = kept.length < MIN_RIVALS_TO_GENERALIZE;
    add({
      kind: "sample_limit",
      label: one
        ? `Only 1 rival found, out of ${candidatesFound} advertisers`
        : `${kept.length} of ${candidatesFound} advertisers`,
      detail: one
        ? "This is one company's playbook, not the category's. Everything above describes how "
          + "they advertise. Treat it as a single data point and run the search again with "
          + "different words before you plan around it."
        : kept.length < 3
          ? "A small set. One strong new entrant would change every count above."
          : "The rest were dropped as marketplaces, funnels, or the wrong market.",
      applies_to: null,
      numerator: kept.length,
      denominator: candidatesFound,
    });
  }

  return out;
}
