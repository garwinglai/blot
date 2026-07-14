/**
 * classifyCreativeImpact — decide whether editing a plan/ad-set field should
 * touch the existing creatives, and if so, how.
 *
 * Creatives are generated eagerly at plan time. When the user later edits the
 * plan, Blot must NOT silently re-burn generation credits, and must NOT ship
 * stale ads either. So each edit is classified by blast radius, and only the
 * cases that actually invalidate creatives prompt the user for an explicit
 * Keep-vs-Regenerate decision (never auto-regen, never auto-discard).
 *
 * The mapping is deterministic (the impact of each field is knowable). The
 * human-facing recommendation copy is a sensible default here; the chat layer
 * may rephrase it. See BLOT-AD-SETS-PAGE-PLAN.md.
 *
 * @param {Object} edit
 * @param {string} edit.field         the field/kind that changed (e.g. "objective", "budget", "ad_count", "placements")
 * @param {*} [edit.from] [edit.to]    values (used for ad_count delta)
 * @param {number} [edit.recommendedCountFrom] [edit.recommendedCountTo]  for budget → count changes
 * @returns {{ impact: "none"|"count_delta"|"content", field: string, reason: string, prompt: boolean, delta?: number }}
 */

// Edits that invalidate the creative's content — the image and/or copy were
// built for the old value, so the ads are now wrong.
const CONTENT_FIELDS = new Set([
  "objective", "offer", "discount", "incentive", "promo", "promotion",
  "product", "product_focus", "conversion_location", "destination", "lead_destination",
]);

// Edits that don't touch the creative at all — targeting, delivery, money, and
// schedule are ad-set/campaign concerns; the same ad runs unchanged.
const NONE_FIELDS = new Set([
  "audience", "targeting", "region", "geo", "placements", "placement",
  "bid_strategy", "bid_amount", "budget_control", "schedule", "start_date",
  "end_date", "landing_url", "name", "ad_set_name",
]);

const CONTENT_REASON = {
  objective: "Switching the objective changes the call to action and how the ad is framed. Your current ads were built for the old goal.",
  destination: "Moving between an Instant Form and a website changes the button and where people land. The image can usually stay; the copy and CTA need a refresh.",
  conversion_location: "Moving between an Instant Form and a website changes the button and where people land. The image can usually stay; the copy and CTA need a refresh.",
  lead_destination: "Moving between an Instant Form and a website changes the button and where people land. The image can usually stay; the copy and CTA need a refresh.",
  offer: "The offer is baked into the image and copy, so the current ads would show the old deal.",
  discount: "The offer is baked into the image and copy, so the current ads would show the old deal.",
  product: "A different product needs new images and copy.",
  product_focus: "A different product needs new images and copy.",
};

const num = (v) => (typeof v === "number" ? v : Number(v) || 0);

function verdict(impact, field, reason, extra = {}) {
  return { impact, field, reason, prompt: impact !== "none", ...extra };
}

export function classifyCreativeImpact(edit = {}) {
  const field = String(edit.field || edit.type || "").toLowerCase();

  if (field === "ad_count" || field === "ad_count_delta") {
    const delta = num(edit.to) - num(edit.from);
    if (delta === 0) return verdict("none", field, "The ad count didn't change.");
    return verdict("count_delta", field,
      delta > 0
        ? `You're adding ${delta} ad${delta === 1 ? "" : "s"}. I'll generate the new one${delta === 1 ? "" : "s"} and keep the rest as they are.`
        : `You're removing ${-delta} ad${-delta === 1 ? "" : "s"}. I'll drop the extra one${-delta === 1 ? "" : "s"} and keep the rest.`,
      { delta });
  }

  if (field === "budget") {
    const { recommendedCountFrom: a, recommendedCountTo: b } = edit;
    if (a != null && b != null && a !== b) {
      const delta = num(b) - num(a);
      return verdict("count_delta", field,
        `This budget fits ${b} ad${b === 1 ? "" : "s"} instead of ${a}. Want me to ${delta > 0 ? `add ${delta}` : `remove ${-delta}`}?`,
        { delta });
    }
    return verdict("none", field, "Budget changed; your ads still fit.");
  }

  if (CONTENT_FIELDS.has(field)) {
    return verdict("content", field, CONTENT_REASON[field] || "This change affects what the ads say or show.");
  }
  if (NONE_FIELDS.has(field)) {
    return verdict("none", field, "This doesn't change the ads themselves.");
  }

  // Unknown field → be safe and ask, rather than silently ship possibly-stale ads.
  return verdict("content", field || "unknown", "This change might affect your ads. Want me to regenerate, or keep them?");
}
