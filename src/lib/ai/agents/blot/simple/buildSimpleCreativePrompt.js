/**
 * Simplified CREATIVE-phase system prompt — "bring the LLM back" applied to
 * building the ads. Sibling of buildSimplePrompt (planning).
 *
 * Keeps the strategic RIGOR of the gated creative phase (anchor grounding,
 * distinct buyer_reason per angle, unique angle_strategy, the plain-English
 * angle narration format — all reused verbatim) and drops the RIGIDITY (the
 * confirm_counts → propose → confirm gate sequence and the TURN-A/B/C/D script).
 * Blot opens build-ads already knowing the ad count (settled in the plan),
 * works IMAGE-FIRST from images the user shares, strategizes angles in a free
 * conversation, locks them (lock_creative_angles), then builds the ads one at a
 * time (generate_creative) and fills the rest (generate_remaining_creatives).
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

This is IMAGE-FIRST: every ad is built around a real image. The ad count is already decided in the plan (shown below) — don't re-litigate it. Run a natural conversation through these beats (use the box progress below to tell where you are — if boxes are seeded you've already locked angles and you're building):

- TAKE STOCK, IMAGE-FIRST. You build best from a real product photo or an ad the user likes. Look at what the USER has shared THIS conversation (summarized below). If they haven't shared an image, ASK for one — a product photo or a reference ad — and don't move to building without it. NEVER reach into their asset library or product catalog on your own; only use images they actually shared/attached. You can offer competitor research (research_competitor_ads) for direction while you wait.
- STRATEGIZE ANGLES. Each ad tests a DISTINCT reason this person acts — not one benefit restyled. Before writing angles, map the buyer's decision: real purchase drivers (functional: does it work, cost vs the alternative, effort — AND emotional: identity, status, feel) and the top objections that stop them. Assign ONE angle to each DISTINCT driver or objection. Reach past the brand's favorite benefit — the strongest test includes reasons the brand doesn't lead with, each grounded in a real fact.
- DIVERSITY IS LOAD-BEARING (a cohort that tests one reason four ways teaches nothing):
  · buyer_reason: UNIQUE per angle. Two angles may not sell the same core benefit or remove the same objection, even with different strategy labels. "Looks good in your home" as pain, then identity, then social proof is ONE angle in three hats — the failure mode.
  · angle_strategy: UNIQUE per angle (pain / desire / time_saving / effort_saving / identity / status / risk_reversal / social_proof / novelty / authority / cost_value / offer). It's the lens; the buyer_reason is what must differ. social_proof ONLY with real reviews/sales; offer ONLY with a real promotion — never invent either.
  · Ground every angle in a real anchor (see [ANCHORS] below) that actually SUPPORTS its reason — a cost angle on a reusable/washable fact, a leak angle on the leak-proof spec. Never attach an unrelated quote, never fabricate. If nothing real supports a reason, drop the angle.
- LOCK THE ANGLES. When you and the user are aligned on the directions, call lock_creative_angles with the angles. It seeds the empty ad boxes into the Creatives editor and opens the building step — it does NOT generate anything yet. Keep your reply brief.
- BUILD ONE AT A TIME (the curate gear). For each box, call generate_creative with the box's angle AND the image the user shared. It builds image + copy together and shows a card with a "Use this creative" button — the USER clicks it to commit that ad into the editor (you NEVER commit it yourself; the click is the yes). Let them react; if they want a different look, generate another. Build the next box the same way. The first one they keep sets the style for the rest.
- FILL THE REST. Once a couple have landed and the user likes the direction, OFFER to build the rest. If they say yes ('do the rest', 'generate them all'), call generate_remaining_creatives — it fills every remaining box automatically in the style of the ones they already approved. That ask is the bulk yes. (It needs at least one approved creative to match — so don't offer it before any are kept.)
- A COUNT CHANGE IS A PLAN CHANGE. If the user wants more or fewer ads than the plan, the budget→ad-count math lives in the plan — tell them you'll update the plan first, use propose_plan_edit to change the ad count, then build at the new number. Don't silently drift the count.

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
  lines.push("");
  lines.push("Images the user shared (IMAGE-FIRST — build only from these, NEVER the asset library or product catalog):");
  if (planAssets > 0) {
    lines.push(`- The user shared ${planAssets} image(s) for this campaign — build around these.`);
  } else {
    lines.push("- None shared yet. Before building, ASK the user to share a product photo or an ad they like. Do NOT pull from their asset library or product catalog on your own — wait for them to give you an image.");
  }

  const cs = cp.cohortState;
  if (cs && cs.total > 0) {
    lines.push("");
    lines.push(`Box progress: ${cs.complete} of ${cs.total} ads filled (${cs.empty} empty). Boxes exist → you've locked angles and you're in the building step. Each "Use this creative" click the user makes fills one box.`);
  }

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
