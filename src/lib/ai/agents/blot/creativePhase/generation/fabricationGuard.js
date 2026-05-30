/**
 * Fabrication guard — deterministic detector for invented social proof.
 *
 * The prompt forbids made-up counts / ratings / rankings (see
 * ANTI_FABRICATION_RULE in buildAdPrompt.js), but the model still reaches for
 * "10/10" or "thousands switched" when it has nothing real — it's the single
 * highest-converting-LOOKING line and the model defaults to it. A fabricated
 * stat reads great and then torches trust the instant the user clicks through
 * and finds no reviews, and it's a Meta/FTC liability. Per the codebase's
 * "deterministic over AI" principle (same reasoning as sanitizeCopy.js for
 * punctuation), we catch it in code rather than trusting the prompt.
 *
 * Scope is SOCIAL PROOF only — customer counts, ratings/scores, rankings, and
 * popularity claims. Product specs and prices ("24-hour cold", "4-layer core",
 * "$39", "holds 3 cups") are NOT flagged: those are exactly the concrete proof
 * we WANT, and the citation rule already governs them.
 *
 * A claim is allowed when it cites a real source: a breakdown slot with a
 * non-empty `source` is trusted (the model pointed it at a real anchor). A
 * claim in the headline/description (no source field) is allowed only when the
 * ad cites a real review somewhere — evidence the brand actually has reviews.
 */

// Each pattern targets a popularity / social-proof signal, never a bare number.
// Ordered so the first match wins for `kind` labeling.
const SOCIAL_PROOF_PATTERNS = [
  { kind: "popularity", re: /\b(loved|trusted|used|chosen|backed)\s+by\b/i },
  { kind: "popularity", re: /\b(thousands|millions|hundreds)\s+of\b/i },
  { kind: "count", re: /\bjoin(?:ed|s)?\s+(?:the\s+)?(?:thousands|millions|hundreds|\d[\d,]*)/i },
  { kind: "count", re: /\b\d[\d,]*\+?\s*(customers|buyers|shoppers|people|parents|pet parents|users|reviews|families|homes|orders|sold|switched|subscribers)\b/i },
  { kind: "rating", re: /\b\d+(?:\.\d+)?\s*\/\s*(?:5|10)\b/ }, // 10/10, 4.5/5 — denominators 5/10 only, so 24/7 isn't a false hit
  { kind: "rating", re: /\b\d(?:\.\d)?\s*(?:out of\s*\d+\s*)?stars?\b/i },
  { kind: "rating", re: /\b\d+[- ]?star\b/i }, // 5-star
  { kind: "rating", re: /★/ },
  { kind: "ranking", re: /#\s?1\b/ },
  { kind: "ranking", re: /\bnumber one\b/i },
  { kind: "ranking", re: /\bbest[- ]?sell(?:er|ers|ing)?\b/i },
  { kind: "ranking", re: /\btop[- ]?rated\b/i },
  { kind: "ranking", re: /\brated\s+#?\d/i },
];

function matchKind(text) {
  if (typeof text !== "string" || !text) return null;
  for (const { kind, re } of SOCIAL_PROOF_PATTERNS) {
    if (re.test(text)) return kind;
  }
  return null;
}

function hasSource(source) {
  return typeof source === "string" && source.trim().length > 0;
}

/**
 * Detect unsourced social-proof claims on a generated ad.
 *
 * @param {object} ad - generated ad: { primary_text_breakdown, headline, description }
 * @returns {{location:string, slot_index?:number, text:string, kind:string}[]}
 *   One finding per offending claim. Empty array = clean.
 */
export function detectFabricatedSocialProof(ad) {
  if (!ad || typeof ad !== "object") return [];
  const findings = [];
  const breakdown = Array.isArray(ad.primary_text_breakdown) ? ad.primary_text_breakdown : [];

  const hasReviewSource = breakdown.some(
    (b) => typeof b?.source === "string" && b.source.trim().toLowerCase().startsWith("review:"),
  );

  breakdown.forEach((slot, idx) => {
    if (hasSource(slot?.source)) return; // cited a real anchor → trust it
    const kind = matchKind(slot?.text);
    if (kind) {
      findings.push({ location: `slot:${slot?.slot || idx}`, slot_index: idx, text: slot.text, kind });
    }
  });

  // Headline + description carry no source field. A social-proof claim there is
  // only legitimate when the ad cites a real review somewhere in the breakdown.
  for (const field of ["headline", "description"]) {
    const kind = matchKind(ad[field]);
    if (kind && !hasReviewSource) {
      findings.push({ location: field, text: ad[field], kind });
    }
  }

  return findings;
}

const KIND_LABEL = {
  count: "customer count",
  rating: "rating/score",
  ranking: "ranking",
  popularity: "popularity",
};

/**
 * Turn findings into the `corrections` shape buildAdPrompt consumes for a
 * corrective regeneration.
 */
export function fabricationCorrections(findings) {
  return (findings || []).map((f) => ({
    text: f.text,
    reason: `no source backs this ${KIND_LABEL[f.kind] || f.kind} claim — do not invent it`,
  }));
}
