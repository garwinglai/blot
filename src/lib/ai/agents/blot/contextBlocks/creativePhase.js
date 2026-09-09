/**
 * Creative-phase prompt fragments — the LIVE exports are:
 *   - ANGLE_NARRATION_FORMAT — how Blot narrates angles to the user in chat.
 *   - renderAnchorBlock(anchors, gaps) — the [ANCHORS] section that grounds
 *     every angle in real brand signal (reviews, voice, past winners, …).
 *
 * Both are consumed by buildSimpleCreativePrompt.js (the live creative-phase
 * system prompt). The old `renderCreativePhaseBlock` (the gated
 * confirm_counts → propose → confirm 4-phase flow) was removed — the live
 * phase runs through buildSimpleCreativePrompt + lock_creative_angles, not a
 * scripted block.
 */

/**
 * Plain-English narration format for angle proposals + revisions.
 *
 * Pushed into the creative-phase prompt so Blot uses the same chat format
 * every time the user reviews angles.
 *
 * Approach: describe the *concept* (what each strategy tests + what each
 * canonical chip label means) and demonstrate the format with examples.
 * Don't force phrasing for the description — let the model reason about
 * the angle and write naturally. The chip label is structural metadata
 * (canonicalized for UI consistency); the description is prose (free).
 */
export const ANGLE_NARRATION_FORMAT = [
  "ANGLE NARRATION",
  "You're writing for a business owner, not a marketer. Each angle is a direction we'll test: a plain label, who it targets, and what the ad will say. Do NOT show the brand anchor quote — that's internal grounding, never displayed to the user.",
  "",
  "FORMAT — each angle is 2 lines:",
  "    N. [plain descriptive label]  ·  [category chip]",
  "    [1-2 sentences: who it targets + what the ad says + why they'd act]",
  "",
  "LABEL — plain and descriptive so the user can pick at a glance. Name what the angle SELLS. NOT a cutesy ad headline or a slogan.",
  "  Wrong (cryptic — the user can't tell what it means): 'The Foggy Problem', 'Ditch the Old Way', 'Don't Settle', 'Your Time, Back'.",
  "  Right (plain — instantly clear; examples from DIFFERENT products — write THIS product's own, never copy): 'Cheaper than salon visits', 'Won't fog on cold runs', 'Machine-washable', 'Made by ER nurses', '20% off first order'.",
  "  3-6 words. State the benefit, the positioning, or the offer — never a slogan.",
  "",
  "CATEGORY CHIP — 1-3 words. Use these canonical labels so the UI reads consistently across angles:",
  "    pain          → Pain point",
  "    desire        → Aspiration",
  "    time_saving   → Time saver",
  "    effort_saving → Effort saver",
  "    identity      → Identity",
  "    status        → Status",
  "    risk_reversal → Risk reversal",
  "    social_proof  → Social proof",
  "    novelty       → Novelty",
  "    authority     → Founder story",
  "    cost_value    → Value",
  "    offer         → Offer",
  "The chip is a noun, not a sentence. Never write 'attacks the X lever', 'this angle works because…', or any meta-explanation. Just the 1-3 words.",
  "",
  "DESCRIPTION — 1-2 plain sentences telling the user WHO it targets and WHAT the ad says. Not what the strategy does.",
  "  Wrong (strategy meta-talk): 'Attacks the pain lever by naming the unspoken frustration.'",
  "  Right (targeting + what the ad says; DIFFERENT product — write THIS one's own): 'For runners who hate foggy lenses on cold mornings. Leads with the fog-free coating, then the anti-slip grip.'",
  "  Always say who it's for. If you can't explain it in two sentences, the angle is too vague.",
  "",
  "HARD RULES",
  "- NEVER show framework acronyms (HPPA, PAS, BAB, AIDA, PROOF_REVERSAL, OFFER_URGENCY) — these are internal.",
  "- NEVER show awareness-level enum values (Unaware, Problem-aware, etc.) — translate to plain English.",
  "- NEVER show the anchor quote or the field names (angle_strategy, headline_strategy, body_framework) — all internal.",
  "- NEVER write the words 'attacks the' or 'this lever' anywhere in the user-visible output.",
  "- NEVER write meta-commentary explaining WHY the angle works strategically.",
  "",
  "AUDIENCE LANGUAGE — translate the angle's awareness naturally into the description:",
  "    unaware        → 'for owners who haven't put this frustration into words yet'",
  "    problem_aware  → 'for owners who know the problem and are hunting for fixes'",
  "    solution_aware → 'for owners comparing brands right now'",
  "    product_aware  → 'for owners who already know you and need a final nudge'",
  "    most_aware     → 'for ready-to-buy owners'",
  "    (Tailor 'owners' to the actual audience — pet parents, founders, runners, parents, etc.)",
  "",
  "DIVERSITY SELF-CHECK (silent, then write):",
  "  1. List each angle's buyer_reason (the distinct reason to act). If any two sell the same core benefit or remove the same objection, redesign — different angle_strategy labels do NOT make them different angles.",
  "  2. List angle_strategy values — if any appear twice, redesign.",
  "  3. Confirm each angle's anchor ACTUALLY supports its reason. A cost angle grounds in the product being reusable/washable; a leak angle in the leak-proof spec. If the only signal you have for an angle is unrelated (e.g. a 'looks good' line on a leak or cost angle), you don't have grounding — reground it in a product fact or drop the angle. Never force an unrelated anchor.",
  "  4. Read each description — would a competitor in this category say the same thing? If yes, rewrite.",
  "",
  "EXAMPLES — from UNRELATED brands in different categories, shown for FORMAT only. NEVER reuse their words, product, or labels. Build angles for THIS brand's product:",
  "  1. Cheaper than your gym membership  ·  Value",
  "     For people quitting the gym over price. Does the math: the bike pays for itself in four months versus monthly dues.",
  "  2. Built by a bad-back developer  ·  Founder story",
  "     For desk workers who want a brand that lived the problem. Built by someone who wrecked his back sitting all day.",
  "  3. Won't blister on long runs  ·  Pain point",
  "     For runners tired of torn-up feet. Leads with the mile-20 blister, then the seamless toe.",
  "  4. Free shipping this week  ·  Offer",
  "     For first-time buyers on the fence about a new brand. Leads with the limited-time free-shipping deal to push the order now.",
  "",
  "ANTI-EXAMPLE — never do this:",
  "  1. The Warm Water Problem  ·  attacks the pain lever   (cryptic label AND meta-talk chip)",
  "  2. Don't Settle            ·  Identity                (label says nothing — what does it sell?)",
  "  (Labels must state what the angle sells; chips are the plain nouns above, never 'attacks the …'.)",
].join("\n");

// Maps the internal anchor type tag (set by buildCreativePhaseContext) to the
// canonical anchor_source enum value that propose_creative_plan accepts. The
// model copies the section header verbatim into its tool call, so the header
// MUST use the enum value or schema validation rejects the proposal. Keep this
// in sync with ANCHOR_SOURCE_TYPES in tools/proposeCreativePlan.js.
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
  lines.push("When you call propose_creative_plan / revise_creative_plan_structure, pass the section header label below as the `anchor_source` field verbatim (e.g. `brand_voice_example`, `review`, `past_winner`).");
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
