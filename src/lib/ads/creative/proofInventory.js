/**
 * What third-party proof does this advertiser actually have?
 *
 * ⚠️ THE BIGGEST GAP AGAINST THE RESEARCH, and it is a DATA gap rather than a
 * prompt one. Reviewing ~35 winning SaaS ads on 2026-08-19 (basetemplates and
 * addogs teardowns), roughly one in six leads with proof and they are among the
 * strongest in the set: Zapier's G2 badge over a customer quote, NordPass's "5,450+
 * businesses" stacked with SOC 2 and ISO 27001, monday.com's "4,000+ HSBC
 * employees", Glean's G2 "Best ROI". Blot has never been able to make one of these,
 * because it has never known whether an advertiser has anything true to put in one.
 *
 * ## Owner-stated, never inferred
 *
 * The rule this file exists to hold is the same one resolveReviewProof holds, one
 * category wider. A model asked for "5,000+ businesses trust us" with nothing in
 * front of it will write it, fluently, and a fabricated customer count is a false
 * claim in a paid ad — the same family as the invented founder and the invented
 * review, and just as invisible to a validity gate, because the picture renders
 * perfectly and only the sentence is false.
 *
 * So proof is recorded ONLY from something the owner said, exactly as they said it,
 * through save_proof_point — the same shape as savePeoplePreference, and the same
 * shape as owner_words on the picture. Nothing here reads a website, guesses from
 * an industry, or promotes a value prop into a statistic.
 *
 * ## Why it lives on ad_guidance
 *
 * Proof describes the ADVERTISER, not one campaign. branding.ad_guidance is already
 * where facts of that kind live (the synthetic-people consent), it is JSONB, and
 * using it means no schema change. Asking again next campaign would be "ask exactly
 * once" broken in a new place.
 *
 * Pure — no IO. The caller hands in ad_guidance and the curated reviews.
 */

/** Where proof points sit on branding.ad_guidance. */
export const PROOF_KEY = "proof_points";

/**
 * The kinds worth having, named for how they get DRAWN rather than how they are
 * filed — a badge is artwork, a count is display type, and the shot differs.
 */
export const PROOF_KINDS = [
  "customer_count",   // "5,450+ businesses", "4,000+ HSBC employees"
  "named_customer",   // a customer the owner may name publicly
  "certification",    // SOC 2, ISO 27001, HIPAA
  "badge",            // G2 Leader, Product Hunt #1, an award
  "rating",           // "4.9 out of 5 on G2"
  "result",           // a measured outcome the owner can stand behind
];

/** Too short to argue anything; a proof point has to carry a fact. */
const MIN_CLAIM = 4;
/** Long enough to be specific, short enough to set as display type in a square. */
const MAX_CLAIM = 120;

const clean = (v) => (typeof v === "string" ? v.trim() : "");

/**
 * Everything this advertiser can honestly put in an ad, in one list.
 *
 * @param {Object} args
 * @param {Object} [args.adGuidance] — branding.ad_guidance
 * @param {Array}  [args.reviews]    — curated reviews (reviewsFromAnchors)
 * @returns {Array<{kind, claim, source}>}
 */
export function resolveProofInventory({ adGuidance = null, reviews = [] } = {}) {
  const out = [];

  const stated = Array.isArray(adGuidance?.[PROOF_KEY]) ? adGuidance[PROOF_KEY] : [];
  for (const p of stated) {
    const claim = clean(p?.claim);
    if (claim.length < MIN_CLAIM || claim.length > MAX_CLAIM) continue;
    const kind = PROOF_KINDS.includes(p?.kind) ? p.kind : "result";
    out.push({ kind, claim, source: "owner" });
  }

  // A real review is proof the owner already holds, and resolveReviewProof is the
  // authority on whether one can carry an ad. Counted here so a business with
  // reviews and nothing else still reaches the proof shot.
  if (Array.isArray(reviews) && reviews.length > 0) {
    out.push({ kind: "rating", claim: `${reviews.length} customer review(s) on file`, source: "reviews" });
  }

  return out;
}

/** Is there anything true enough to build a proof-led ad around? */
export function hasUsableProof(inventory) {
  return Array.isArray(inventory) && inventory.length > 0;
}

/**
 * The proof points an ad may actually SET, owner-stated only.
 *
 * ⚠️ REVIEWS ARE EXCLUDED HERE ON PURPOSE. "3 customer review(s) on file" is a fact
 * about the account, not a line anyone would print in an ad, and it exists in the
 * inventory only so a business with reviews still reaches the proof register. The
 * quote itself belongs to resolveReviewProof, which knows how to pick one.
 */
export function printableProof(inventory) {
  return (Array.isArray(inventory) ? inventory : []).filter((p) => p.source === "owner");
}

/**
 * Normalise one point for storage. Returns null when it is not worth keeping, so
 * the tool refuses rather than writing a claim too vague to build on.
 */
export function normalizeProofPoint(raw) {
  const claim = clean(raw?.claim);
  if (claim.length < MIN_CLAIM || claim.length > MAX_CLAIM) return null;
  return {
    kind: PROOF_KINDS.includes(raw?.kind) ? raw.kind : "result",
    claim,
    stated_at: clean(raw?.stated_at) || null,
  };
}

export const PROOF_LIMITS = { MIN_CLAIM, MAX_CLAIM };
