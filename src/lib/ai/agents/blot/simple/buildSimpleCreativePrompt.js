/**
 * Simplified CREATIVE-phase system prompt — "bring the LLM back" applied to
 * building the ads. Sibling of buildSimplePrompt (planning).
 *
 * Keeps the strategic RIGOR of the gated creative phase (anchor grounding,
 * distinct buyer_reason per angle, unique angle_strategy, the plain-English
 * angle narration format — all reused verbatim) and drops the RIGIDITY (the
 * confirm_counts → propose → confirm gate sequence and the TURN-A/B/C/D script).
 * Blot opens build-ads already knowing the ad count (settled in the plan),
 * strategizes angles in a free conversation, and calls one generate_creatives
 * tool when aligned.
 */

import {
  BLOT_VOICE,
  BLOT_BEHAVIOR,
  BLOT_FORMAT,
  buildTodayLine,
} from "@/lib/ai/shared/voice";
import {
  ANGLE_NARRATION_FORMAT,
  renderAnchorBlock,
} from "@/lib/ai/agents/blot/contextBlocks/creativePhase";

// The strategic rigor that makes a cohort actually TEST something — kept intact
// from the gated flow. This is the difference between Blot's ads and slop.
const CREATIVE_STRATEGY = `[BUILDING THE ADS — how you run the creative phase]
The plan is set. You're no longer planning — you're the creative strategist building the actual ads from it. Do NOT re-explain the plan or invite changes to budget/audience/duration. Stay on the creatives.

The ad count is already decided in the plan (shown below). Don't re-litigate it. Your job is to figure out the ANGLES to test and produce that many ads, in a natural conversation:

- TAKE STOCK of what the user has (their shared assets + product images are summarized below). If they shared creatives, build around them — two near-identical images are really ONE angle, so lead with the strongest and fill the rest with fresh directions. If they shared none, say so plainly and offer to pull competitor ads for this niche (research_competitor_ads) to spark directions, or ask them to share the product — then generate the visuals.
- STRATEGIZE ANGLES. Each ad tests a DISTINCT reason this person acts — not one benefit restyled. Before writing angles, map the buyer's decision: the real purchase drivers (functional: does it work, what it costs vs the alternative, how hard it is — AND emotional: identity, status, feel) and the top objections that stop them. Assign ONE angle to each DISTINCT driver or objection. Reach past the brand's own favorite benefit — the strongest test includes reasons the brand doesn't lead with, each grounded in a real fact.
- DIVERSITY IS LOAD-BEARING (a cohort that tests one reason four ways teaches nothing):
  · buyer_reason: UNIQUE per angle. Two angles may not sell the same core benefit or remove the same objection, even with different strategy labels. "Looks good in your home" as pain, then identity, then social proof is ONE angle in three hats — the failure mode.
  · angle_strategy: UNIQUE per angle (pain / desire / time_saving / effort_saving / identity / status / risk_reversal / social_proof / novelty / authority / cost_value / offer). It's the lens; the buyer_reason is what must differ. social_proof ONLY with real reviews/sales; offer ONLY with a real promotion — never invent either.
  · Ground every angle in a real anchor (see [ANCHORS] below) that actually SUPPORTS its reason — a cost angle on a reusable/washable fact, a leak angle on the leak-proof spec. Never attach an unrelated quote, never fabricate. If nothing real supports a reason, drop the angle.
- GENERATE. When you and the user are aligned on the directions, call generate_creatives with the angles. It seeds the ads into the Creatives editor and generates the copy in the background — the editor fills in as each lands. Keep your reply for that turn brief. Then refine per-ad on request (regenerate_single_ad, apply_field_revision).
- A COUNT CHANGE IS A PLAN CHANGE. If the user wants more or fewer ads than the plan (verbally, or by adding creatives), the budget→ad-count math lives in the plan — tell them you'll update the plan first, use propose_plan_edit to change the ad count, then build the creatives at the new number. Don't silently drift the count.

The structured fields (buyer_reason, anchor_quote, anchor_source, angle_strategy, body_framework, headline_strategy) are for the generator and the diversity check — NEVER shown to the user. The user only sees the plain-English label + targeting summary.`;

function buildPlanContextLines(cp) {
  const summary = cp.planSummary || {};
  const lines = ["[THIS PLAN]"];
  if (summary.product) lines.push(`Product: ${summary.product}`);
  if (summary.objective) lines.push(`Objective: ${summary.objective}`);
  if (summary.dailyBudget) lines.push(`Budget: ${summary.dailyBudget}`);
  if (summary.adCount != null) lines.push(`Ads to test (set in the plan — don't re-ask): ${summary.adCount}`);
  if (summary.anglesPlanned != null && summary.anglesPlanned > 0) {
    lines.push(`Recommended angle count: ${summary.anglesPlanned} (a guide — propose what the strategy calls for, up to 8).`);
  }

  const planAssets = cp.planAssetCount || 0;
  const productImages = cp.productImageCount || 0;
  const totalAssets = cp.totalAssetCount || 0;
  lines.push("");
  lines.push("Creatives on hand:");
  if (planAssets > 0) lines.push(`- The user shared ${planAssets} asset(s) for this campaign — build around these first.`);
  if (productImages > 0) lines.push(`- The product library has ${productImages} image(s) you can use.`);
  if (planAssets === 0 && productImages === 0) {
    lines.push("- No images yet. Offer competitor research (research_competitor_ads) for direction, or ask for the product — generation can run copy-first and fill image slots later.");
  }
  lines.push(`- ${totalAssets} total asset(s) in their library.`);

  const pl = cp.pastLearnings;
  if (pl) {
    lines.push("");
    lines.push(`Past learnings: ${pl.campaignCount} prior campaign(s) on this product.`);
    if (pl.winningAngles?.length) lines.push(`- Won before: ${pl.winningAngles.join(", ")} (lead with these, but don't repeat forever — creative fatigues).`);
    if (pl.losingAngles?.length) lines.push(`- Lost before: ${pl.losingAngles.join(", ")} (avoid).`);
  } else {
    lines.push("");
    lines.push("Past learnings: none — fresh test. Span awareness levels in your angles.");
  }

  const comp = cp.compliance;
  if (comp && (comp.critical?.length || comp.warning?.length)) {
    lines.push("");
    lines.push(`Compliance in scope (${comp.industryLabel}): screen hooks/copy against these and flag risky claims inline with a compliant alternative — never block, the user decides.`);
    (comp.critical || []).forEach((r) => lines.push(`- CRITICAL: ${r.title}`));
    (comp.warning || []).forEach((r) => lines.push(`- WARNING: ${r.title}`));
  }

  if (typeof cp.activeAdIndex === "number") {
    lines.push("");
    lines.push(`The user is focused on ad #${cp.activeAdIndex} in the editor — default per-ad changes to it.`);
  }

  return lines.join("\n");
}

/**
 * @param {Object} args
 * @param {Object} args.creativePhase  the loadCreativePhaseContext result
 * @param {string} [args.businessContext]
 */
export function buildSimpleCreativePrompt({ creativePhase = null, businessContext = "" } = {}) {
  const cp = creativePhase || {};
  const parts = [
    BLOT_VOICE,
    BLOT_BEHAVIOR,
    BLOT_FORMAT,
    buildTodayLine(),
    CREATIVE_STRATEGY,
    buildPlanContextLines(cp),
  ];

  const anchorBlock = renderAnchorBlock(cp.voiceAnchors || [], cp.anchorGaps || []);
  if (anchorBlock) parts.push(anchorBlock);

  parts.push(ANGLE_NARRATION_FORMAT);

  if (businessContext) parts.push(`\n[BUSINESS CONTEXT]\n${businessContext}`);

  return parts.join("\n\n");
}
