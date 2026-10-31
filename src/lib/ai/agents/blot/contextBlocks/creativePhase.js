/**
 * renderAnchorBlock(anchors, gaps): the [ANCHORS] section that grounds every angle in real brand
 * signal (reviews, voice, past winners). Rendered with [THIS PLAN] (simple/thisPlan.js).
 */
// Maps the internal anchor type tag (set by buildCreativePhaseContext) to the section header label
// the block shows, in the authority order below.
const ANCHOR_TYPE_TO_SOURCE_ENUM = {
  brand_voice_examples: "brand_voice_example",
  reviews: "review",
  past_winners: "past_winner",
  landing_page: "landing_page",
  product_description: "product_description",
  brand_voice: "brand_voice_rule",
};

export function renderAnchorBlock(anchors, gaps) {
  const safeAnchors = Array.isArray(anchors) ? anchors : [];
  const safeGaps = Array.isArray(gaps) ? gaps : [];
  if (safeAnchors.length === 0 && safeGaps.length === 0) return "";

  const lines = ["[ANCHORS — verbatim brand signal you must cite when proposing angles]"];
  lines.push("Use these as the source of truth for every angle. Each angle you propose must cite at least one anchor verbatim (the user wants to see WHY you picked it). Never invent reviews, quotes, or stats. If a customer-voice anchor doesn't exist, say so — don't fabricate.");
  lines.push("");
  lines.push("Authority order (highest → lowest):");
  lines.push("  1. brand_voice_example — verbatim brand sentences");
  lines.push("  2. review — real customer voice");
  lines.push("  3. past_winner — proven angles for this product");
  lines.push("  4. landing_page — brand's self-description");
  lines.push("  5. product_description — what the product is");
  lines.push("  6. brand_voice_rule — declared rules and tone");
  lines.push("");

  if (safeAnchors.length === 0) {
    lines.push("No anchors available yet (brand is thin on scraped content + has no synced reviews).");
  } else {
    for (const a of safeAnchors) {
      const sourceLabel = ANCHOR_TYPE_TO_SOURCE_ENUM[a.type] || a.type;
      lines.push(`### ${sourceLabel} (authority: ${a.authority || "n/a"})`);
      if (a.type === "brand_voice_examples" && Array.isArray(a.examples)) {
        a.examples.slice(0, 5).forEach((e) => lines.push(`- "${truncate(e, 200)}"`));
      } else if (a.type === "reviews" && Array.isArray(a.reviews)) {
        a.reviews.slice(0, 8).forEach((r) => {
          const verified = r.verified || r.reviewer_verified ? " (verified)" : "";
          const rating = r.rating ? `${r.rating}★` : "";
          lines.push(`- ${rating}${verified} — "${truncate(r.body || r.text || "", 240)}"`);
        });
      } else if (a.type === "past_winners") {
        if (a.winning_angles?.length) lines.push(`Winning angles: ${a.winning_angles.join(", ")}`);
        if (a.losing_angles?.length) lines.push(`Losing angles (avoid): ${a.losing_angles.join(", ")}`);
        if (a.creative_insights?.length) {
          lines.push("Insights:");
          a.creative_insights.slice(0, 4).forEach((i) => lines.push(`  - ${i}`));
        }
      } else if (a.type === "landing_page" && Array.isArray(a.excerpts)) {
        a.excerpts.slice(0, 6).forEach((e) => lines.push(`- [${e.type}] ${truncate(e.text, 200)}`));
      } else if (a.type === "product_description" && a.text) {
        lines.push(truncate(a.text, 400));
      } else if (a.type === "brand_voice") {
        if (a.rules?.length) lines.push(`Rules: ${a.rules.join(", ")}`);
        if (a.tone?.length) lines.push(`Tone: ${a.tone.join(", ")}`);
      }
      lines.push("");
    }
  }

  if (safeGaps.length > 0) {
    lines.push("Anchor gaps — be careful, these signals are missing:");
    for (const gap of safeGaps) {
      const guidance = ANCHOR_GAP_GUIDANCE[gap];
      lines.push(`- ${gap}${guidance ? ` — ${guidance}` : ""}`);
    }
  }

  return lines.join("\n");
}

const ANCHOR_GAP_GUIDANCE = {
  no_reviews: "no customer reviews synced. NEVER fabricate testimonials, ratings, or customer quotes. Lean on brand_voice_examples and landing_page excerpts instead.",
  first_campaign: "no past campaign data. Don't claim 'best-seller' or 'most popular' without evidence.",
  sparse_brand_voice: "limited brand voice signal. Stay close to value props verbatim. Conservative tone.",
  no_scraped_pages: "no landing page content scraped. Lean on product description + brand voice rules.",
  no_product_description: "no product description. Don't invent product features.",
  no_assets: "no visual assets in library. Image slots will stay empty for now.",
};

function truncate(s, n) {
  if (typeof s !== "string") return "";
  const trimmed = s.trim();
  return trimmed.length <= n ? trimmed : `${trimmed.slice(0, n - 1).trimEnd()}…`;
}
