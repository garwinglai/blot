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
  // off three ads is a coincidence with a headline.
  if (all.length >= 5) {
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
  const labelled = tagged(all);
  if (labelled.length >= 3) {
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

  // ── Cadence ───────────────────────────────────────────────────────────────
  // ⚠️ THE NUMBER THAT SIZES A CREATIVE BUDGET. How many ads the set has
  // launched in the last quarter says how fast an owner has to ship to keep up,
  // and it is only computable because the unshown library is stored now.
  const cutoff = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);
  const fresh = all.filter((a) => String(a.started_on) >= cutoff);
  add({
    kind: "cadence",
    label: fresh.length
      ? `${fresh.length} new ad${fresh.length === 1 ? "" : "s"} in 90 days`
      : "No new ads in 90 days",
    detail: fresh.length
      ? `Across ${kept.length} rival${kept.length === 1 ? "" : "s"}. That is the pace you would be matching.`
      : "The whole set is running creative it launched over three months ago.",
    applies_to: null,
    numerator: fresh.length,
    denominator: all.length,
  });

  // ── Sample ────────────────────────────────────────────────────────────────
  // ⚠️ ALWAYS, AND LAST. Every finding above is only as good as the set it was
  // counted over, and a reader who cannot see how thin that set is will trust a
  // count of three the way they would trust a count of thirty.
  if (Number.isInteger(candidatesFound) && candidatesFound > 0) {
    add({
      kind: "sample_limit",
      label: `${kept.length} of ${candidatesFound} advertisers`,
      detail: kept.length < 3
        ? "A small set. One strong new entrant would change every count above."
        : "The rest were dropped as marketplaces, funnels, or the wrong market.",
      applies_to: null,
      numerator: kept.length,
      denominator: candidatesFound,
    });
  }

  return out;
}
