/**
 * Which wordings of one ad's copy actually ship to Meta.
 *
 * ## What Meta does with them
 *
 * A single ad may carry up to 5 primary texts, 5 headlines and 5 descriptions
 * (`asset_feed_spec.bodies` / `.titles` / `.descriptions`). Meta then picks a
 * combination PER IMPRESSION — per person, per placement, forever. It is not an
 * A/B test that crowns a winner and stops.
 *
 * Blot shipped one of each until 2026-08-19: the arrays existed all the way down
 * the pipeline and every one of them held exactly one string. So the wording was
 * decided once, by a model, in a single pass, and then never questioned again by
 * the only system that could actually measure it.
 *
 * ## The line this file holds: many WORDINGS, one ARGUMENT
 *
 * ⚠️ THIS IS NOT DYNAMIC CREATIVE AND MUST NOT BECOME IT. Meta's Dynamic Creative
 * pools every image and every line into one ad and mixes freely. That would
 * destroy the thing Blot is built on: one ad = one angle, and the analyzer walks
 * generated_ads → creative_experiments → angle to answer "which argument worked".
 * Serve ad 1's picture with ad 3's headline and that question has no answer, and
 * product_learnings.winning_angles starts recording noise.
 *
 * So the picture stays fixed and only the WORDS vary, and the words all have to
 * argue the same thing. This is the same failure the campaign-wide offer caused
 * one level up — one claim leaking into all three ads collapsed the test — which
 * is why the containment here is mechanical rather than a line in a prompt.
 *
 * ## The four gates
 *
 *   1. OWNER'S WORDS ARE NOT A/B TESTED. If the advertiser wrote the line, it
 *      ships alone. Quietly running four rewrites of a sentence someone approved
 *      is approval theatre.
 *   2. NO NEW FIGURE. An alternate may only name money, a percentage or a
 *      multiple that the approved primary already names. This is where a
 *      fabricated statistic would get in — the primary gets read carefully by a
 *      human and alternate four does not.
 *   3. NO NEAR-DUPLICATES. Two wordings that differ by a comma teach Meta
 *      nothing and cost a slot that a real alternative could have used.
 *   4. NOTHING UNSHIPPABLE. Over Meta's api_max is a rejected ad. Dropped here
 *      rather than at the API, because one bad alternate must never cost the ad.
 *   5. THE APPROVED HOOK SURVIVES. When the owner agreed an opening line and the
 *      lead body carries it verbatim, every alternate has to carry it too.
 *      Otherwise the line they signed off appears in one of four impressions and
 *      the other three open with something nobody approved.
 *
 * Every gate DROPS the offending alternate and keeps going. The primary is never
 * dropped, so the worst case is exactly what shipped before this file existed.
 *
 * Pure — no IO, no model calls.
 */

import { figuresIn } from "./figures";
import { carriesLine } from "./ownerPictureWords";

/** Meta's cap per text field on asset_feed_spec. */
export const META_TEXT_MAX = 5;

/**
 * How alike two wordings may be before the second one is redundant. Measured as
 * shared words over total distinct words (Jaccard), which is SYMMETRIC.
 *
 * ⚠️ THE FIRST VERSION MEASURED AGAINST THE SHORTER LINE AND WAS WRONG, in a way
 * that killed exactly the alternates worth having. "Agency-level Meta ads,
 * handled" → "Agency-level Meta ads for $59 a month" scored 4/5 and got dropped
 * as a duplicate, when adding the price is one of the most meaningful things a
 * second headline can do. Asymmetric similarity punishes a line for ADDING
 * information, because everything the short line said still appears in the long
 * one. Counting the additions in the denominator fixes it.
 *
 * 0.8 then reads the way it should: "Stop wasting money on Meta ads" vs "Stop
 * wasting money on your Meta ads" is 0.86 and one goes, while a reworded
 * argument with real new content survives.
 */
const NEAR_DUPLICATE_RATIO = 0.8;

const words = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

/**
 * Are these two lines the same line wearing a different coat?
 *
 * Compared as word SETS rather than in order, so a reordered clause does not buy
 * a slot it has not earned.
 */
export function nearDuplicate(a, b) {
  const sa = new Set(words(a));
  const sb = new Set(words(b));
  if (!sa.size || !sb.size) return false;
  let shared = 0;
  for (const w of sa) if (sb.has(w)) shared += 1;
  const distinct = sa.size + sb.size - shared;
  return distinct > 0 && shared / distinct >= NEAR_DUPLICATE_RATIO;
}

/**
 * Does this line still contain the one the owner agreed to?
 *
 * The same containment rule the picture words use, one field over, so it is the
 * same function — `carriesLine` treats an empty needle as "no", and here an
 * absent requirement means there is nothing to fail.
 */
export function stillCarries(line, required) {
  return !String(required || "").trim() || carriesLine(line, required);
}

/**
 * Does this alternate name a figure the approved copy does not?
 *
 * Checked against the WHOLE approved brief (primary text, headline, description,
 * the angle's own hook) rather than just the one field, because "$59/month" can
 * legitimately live in the headline and be echoed in an alternate body.
 */
export function inventsAFigure(candidate, approvedTexts) {
  const allowed = new Set(figuresIn(...(approvedTexts || [])));
  return figuresIn(candidate).some((f) => !allowed.has(f));
}

/**
 * Decide the shipping list for one text field.
 *
 * @param {Object}   args
 * @param {string}   args.primary        — the approved line. Always index 0, never dropped.
 * @param {string[]} [args.alternates]   — candidate rewordings, in the writer's own order.
 * @param {number}   args.maxChars       — Meta's display_max for this field: the point
 *   the feed truncates, not the point Meta rejects. Copy past it is not read.
 * @param {boolean}  [args.ownerStated]  — the advertiser wrote the primary themselves.
 * @param {string[]} [args.approvedTexts]— everything already approved for this ad, for the figure check.
 * @param {string}   [args.mustContain]  — a line every variant has to keep (the agreed hook).
 * @returns {{ texts: string[], dropped: Array<{text: string, reason: string}> }}
 *
 * `dropped` is returned rather than swallowed so the caller can log WHY a
 * variant did not ship. A gate that silently eats its input is a gate nobody can
 * debug when the count comes back as one.
 */
export function resolveTextVariants({
  primary,
  alternates = [],
  maxChars,
  ownerStated = false,
  approvedTexts = [],
  mustContain = null,
} = {}) {
  const lead = typeof primary === "string" ? primary.trim() : "";
  if (!lead) return { texts: [], dropped: [] };

  const dropped = [];
  const drop = (text, reason) => { dropped.push({ text, reason }); };

  // Gate 1. Their sentence, their call. Blot may offer to write alternates when
  // asked; it may not quietly run four rewrites of a line someone signed off.
  if (ownerStated) {
    for (const a of alternates) if (String(a || "").trim()) drop(String(a).trim(), "owner_stated");
    return { texts: [lead], dropped };
  }

  const allowedFigureSources = approvedTexts.length ? approvedTexts : [lead];
  // ⚠️ ONLY ENFORCED WHEN THE LEAD ITSELF CARRIES THE LINE. The writer is allowed
  // to tighten an agreed hook for rhythm, and when it has, there is no verbatim
  // anchor left to test an alternate against — demanding one there would drop
  // every alternate on every ad with a directed hook. Gate where you can be sure.
  const required = mustContain && stillCarries(lead, mustContain) ? mustContain : null;
  const kept = [lead];

  for (const raw of Array.isArray(alternates) ? alternates : []) {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (!text) continue;
    if (kept.length >= META_TEXT_MAX) { drop(text, "over_meta_cap"); continue; }
    // Gate 4 first: length is the only one that would make Meta reject the ad.
    if (Number.isFinite(maxChars) && text.length > maxChars) { drop(text, "too_long"); continue; }
    // Gate 2.
    if (inventsAFigure(text, allowedFigureSources)) { drop(text, "invented_figure"); continue; }
    // Gate 5.
    if (required && !stillCarries(text, required)) { drop(text, "dropped_agreed_line"); continue; }
    // Gate 3, against everything already kept — including the primary.
    if (kept.some((k) => nearDuplicate(k, text))) { drop(text, "near_duplicate"); continue; }
    kept.push(text);
  }

  return { texts: kept, dropped };
}

/**
 * The same decision across a whole creative's copy, in the `{ text, length }`
 * shape cohort_drafts stores.
 *
 * @param {Object} args
 * @param {Object} args.generated   — a generateSingleAd result (primary_text, headline, description + *_alternates)
 * @param {Object} [args.limits]    — META_LIMITS, injected so this module stays dependency-light
 * @param {Object} [args.ownerStated] — per-field flags: { primary_text, headline, description }
 * @param {string} [args.agreedHook]  — the opening line the owner signed off, if any
 * @returns {{ copy: Object, dropped: Array }}
 */
export function copyWithVariants({ generated, limits, ownerStated = {}, agreedHook = null } = {}) {
  const g = generated || {};
  const approved = [g.primary_text, g.headline, g.description, agreedHook].filter(Boolean);

  const field = (primary, alternates, key) => {
    const { texts, dropped } = resolveTextVariants({
      primary,
      alternates,
      /**
       * ⚠️ display_max, NOT api_max. This gate measured against Meta's REJECTION
       * threshold (2,200 chars for a body), so the only variant it could ever drop
       * was one Meta would have refused outright — seventeen times past the point a
       * human stops reading. All eight bodies on live plan 6dfaf726 ran 185-267
       * chars against a 125-char cut and every one of them sailed through here.
       *
       * The lead is capped by the schema and is never dropped, so this only ever
       * costs an over-long alternate, which is exactly what it should cost.
       */
      maxChars: limits?.[key]?.display_max,
      ownerStated: Boolean(ownerStated[key]),
      approvedTexts: approved,
      // The hook is an OPENING line, so it binds the body. A headline is its own
      // line and a good alternate headline is allowed to say something else.
      mustContain: key === "primary_text" ? agreedHook : null,
    });
    return {
      slots: texts.map((text) => ({ text, length: text.length })),
      dropped: dropped.map((d) => ({ ...d, field: key })),
    };
  };

  const primaryText = field(g.primary_text, g.primary_text_alternates, "primary_text");
  const headline = field(g.headline, g.headline_alternates, "headline");
  // ⚠️ DESCRIPTION SHIPS ALONE ON PURPOSE. It does not render on Stories, Reels
  // or most feed placements, so a second one buys close to no impressions while
  // costing a slot's worth of review attention on the approval surface.
  const description = field(g.description, [], "description");

  return {
    copy: {
      primary_texts: primaryText.slots,
      headlines: headline.slots,
      descriptions: description.slots,
    },
    dropped: [...primaryText.dropped, ...headline.dropped, ...description.dropped],
  };
}
