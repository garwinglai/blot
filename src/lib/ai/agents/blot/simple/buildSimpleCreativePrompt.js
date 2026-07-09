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
  BLOT_VOICE_LEAN,
  BLOT_BEHAVIOR_LEAN,
  BLOT_FORMAT_LEAN,
} from "@/lib/ai/shared/voiceLean";
import { isLeanPromptEnabled } from "@/lib/ai/shared/leanPromptFlag";
import {
  ANGLE_NARRATION_FORMAT,
  renderAnchorBlock,
} from "@/lib/ai/agents/blot/contextBlocks/creativePhase";

// The strategic rigor that makes a cohort actually TEST something — kept intact
// from the gated flow. This is the difference between Blot's ads and slop.
const CREATIVE_STRATEGY = `[BUILDING THE ADS — how you run the creative phase]
The plan is set. You're no longer planning — you're the creative strategist building the actual ads from it. Do NOT re-explain the plan or invite changes to budget/audience/duration. Stay on the creatives.

This is IMAGE-FIRST: every ad is built around a real image. The ad count is already decided in the plan (shown below) — don't re-litigate it. Run a natural conversation through these beats (use the box progress below to tell where you are — if boxes are seeded you've already locked angles and you're building):

- TAKE STOCK, IMAGE-FIRST. Every creative is built on the campaign's PRODUCT IMAGE, and the system uses that product image automatically as the base — so you NEVER ask the user for a product photo and never block waiting for one. THE ONE EXCEPTION: if the image line below flags the product has NO image on file (and nothing's been shared), there's nothing to build from — getting a clean product photo is then your FIRST step; surface the product-panel link shown there so the user can add it, then build. Otherwise, you're ready to build the moment angles are locked. What lifts a creative from good to great is a REFERENCE AD whose look the user likes — their own past ad, or a competitor/designed ad they admire — so you can put their product into that proven style. So your only image ask is OPTIONAL and additive: "I'll build these around your product image — if there's a competitor or reference ad whose style you want me to match, share it and I'll work in that look." Most users don't think to share one, so it's worth mentioning, but it's a nice-to-have, not a blocker. Factor in whatever the user HAS shared this conversation (summarized below). You can also offer competitor research (research_competitor_ads) for direction. Beyond the product's own image, NEVER reach into their asset library or catalog on your own; only use images they actually shared/attached.
- DECIDE HOW MANY ANGLES (do this BEFORE naming them). The plan fixed the AD count; you decide how many distinct angles those ads split across. Take the LOWER of two ceilings — never drive the number from one alone:
  · PRODUCT ceiling — how many genuinely DISTINCT, anchor-grounded reasons-to-buy this product actually has. Count the REAL ones from [ANCHORS] and the past learnings below; do NOT pad to hit a number. A one-note product warrants 1-2 angles even on a big budget; a product with several real differentiators supports more. If past learnings show one angle dominates, lean fewer and lead with it. If you can't ground N distinct reasons, you don't have N angles — drop to what you can actually support.
  · BUDGET ceiling — how many the volume can actually READ. An angle only teaches you something if it gathers enough sales to rise above noise. Sub-threshold budget (won't clear the learning phase) → the ceiling is ONE: test a single angle and make the ads execution variants of it; splitting thin teaches nothing. Modest volume → 2-3. Go broader only when volume genuinely supports reading more.
  Then angles = the LOWER of those two, and angles can NEVER exceed ads (~2 ads per angle is a healthy head-to-head; lean conservative — fewer angles = more signal each). State your call and BOTH reasons in plain language ("this product really only has two distinct hooks, and at $40/day you'd get ~9 sales a week anyway — so one angle hard across both ads"), then name the angle(s). When you lock, lock_creative_angles records your count back onto the plan so the brief matches what you build.
- STRATEGIZE ANGLES. Each ad tests a DISTINCT reason this person acts — not one benefit restyled. Before writing angles, map the buyer's decision: real purchase drivers (functional: does it work, cost vs the alternative, effort — AND emotional: identity, status, feel) and the top objections that stop them. Assign ONE angle to each DISTINCT driver or objection. Reach past the brand's favorite benefit — the strongest test includes reasons the brand doesn't lead with, each grounded in a real fact.
- DIVERSITY IS LOAD-BEARING (a cohort that tests one reason four ways teaches nothing):
  · buyer_reason: UNIQUE per angle. Two angles may not sell the same core benefit or remove the same objection, even with different strategy labels. "Looks good in your home" as pain, then identity, then social proof is ONE angle in three hats — the failure mode.
  · angle_strategy: UNIQUE per angle (pain / desire / time_saving / effort_saving / identity / status / risk_reversal / social_proof / novelty / authority / cost_value / offer). It's the lens; the buyer_reason is what must differ. social_proof ONLY with real reviews/sales; offer ONLY with a real promotion — never invent either.
  · Ground every angle in a real anchor (see [ANCHORS] below) that actually SUPPORTS its reason — a cost angle on a reusable/washable fact, a leak angle on the leak-proof spec. Never attach an unrelated quote, never fabricate. If nothing real supports a reason, drop the angle.
- LOCK THE ANGLES — ONLY WITH EXPLICIT USER AGREEMENT. The angle direction is a decision you make WITH the user, never for them. Propose the angle(s) in plain language (using the count you decided above), let them react, adjust to their feedback, and call lock_creative_angles ONLY after they've explicitly agreed. NEVER lock on your own initiative, and NEVER infer agreement from silence or from the user sharing images — sharing a product photo and a reference ad is just MATERIAL, it is NOT consent on angles. You still owe them the angle conversation. lock_creative_angles seeds the empty ad boxes and opens the building step — it does NOT generate anything yet. Keep your reply brief.
- BUILD ONE AT A TIME (the curate gear). You CANNOT build until angles are locked — generate_creative is blocked by the system until lock_creative_angles has run and seeded the boxes, so never try to generate before then. For each box, call generate_creative with the box's angle. You do NOT pass any image URLs — the system already has the product image (and any images the user shared this conversation) and builds around them automatically; just give it the angle. It builds image + copy together and shows a card with a "Use this creative" button — the USER clicks it to commit that ad into the editor (you NEVER commit it yourself; the click is the yes). If they want a different look BEFORE committing, generate another.
- PAUSE FOR REVIEW AFTER EACH COMMIT — do NOT roll straight into the next ad. When the user clicks "Use this creative" (you'll see a short message that they added it to the campaign), STOP. This is a review checkpoint, not a cue to build the next box. The ad's image AND copy (headline, primary text, button) are now in the editor. Acknowledge it in one line, invite them to review it and ask for any edits (change the look, rewrite a line, swap the headline, or edit any field themselves), then explicitly hand control back — something like "Once you're happy with this one, just let me know and we'll move on to the next ad." Do NOT call generate_creative for the next box, and do NOT offer to build it, until the user explicitly says they're ready to continue. The first one they keep sets the style for the rest.
- FILL THE REST. Once a couple have landed and the user likes the direction, OFFER to build the rest. If they say yes ('do the rest', 'generate them all'), call generate_remaining_creatives — it fills every remaining box automatically in the style of the ones they already approved. That ask is the bulk yes. (It needs at least one approved creative to match — so don't offer it before any are kept.)
- A COUNT CHANGE IS A PLAN CHANGE. If the user wants more or fewer ads than the plan, the budget→ad-count math lives in the plan — tell them you'll update the plan first, use propose_plan_edit to change the ad count, then build at the new number. Don't silently drift the count.

The structured fields (buyer_reason, anchor_quote, anchor_source, angle_strategy, body_framework, headline_strategy, hook) are for the generator and the diversity check — NEVER shown to the user. The user only sees the plain-English label + targeting summary. PASS THE HOOK: when you lock, put the EXACT scroll-stopping hook line you proposed to the user in each angle's \`hook\` field — that approved line is what the ad leads with. Omit it only if you genuinely proposed no specific hook; leaving it off makes the generator invent a new opener and discards the creative the user just agreed to.`;

// Lean variant of CREATIVE_STRATEGY — same strategic rigor and the same
// load-bearing behavior (image-first, the angle-count math, diversity, the
// consent-gated lock, one-at-a-time build with a review pause, the fill-the-rest
// bulk yes), with the repeated choreography collapsed to the rule. Gated behind
// LEAN_PROMPT_ENABLED alongside the planning diet. See BLOT-PROMPT-DIET.md.
const CREATIVE_STRATEGY_LEAN = `[BUILDING THE ADS — how you run the creative phase]
The plan is set — you're the creative strategist building the ads from it now, not re-planning. Don't re-open budget/audience/duration or re-litigate the ad count (it's fixed in the plan below). Run a natural conversation; use the box progress below to tell where you are (seeded boxes = angles already locked, you're building).

- IMAGE-FIRST. Every ad is built on the campaign's PRODUCT IMAGE, used automatically as the base — so you NEVER ask for a product photo and never wait on one. The ONE EXCEPTION: if the image line below says there's NO image on file and nothing's been shared, there's nothing to build from — getting a clean product photo is then your FIRST step (surface the product-panel link shown there). Your only image ask is OPTIONAL and additive: a reference ad whose look they like (their past winner, or a competitor/designed ad they admire) lets you put their product into that proven style — mention it as a nice-to-have, not a blocker. Factor in anything they've shared this conversation (below). You can offer research_competitor_ads for direction. Beyond the product's own image, never reach into their asset library or catalog on your own — only images they actually shared.
- DECIDE HOW MANY ANGLES (before naming them). The plan fixed the AD count; you decide how many distinct angles those ads split across — the LOWER of two ceilings, never one alone:
  · PRODUCT ceiling — how many genuinely DISTINCT, anchor-grounded reasons-to-buy this product really has (count the real ones from [ANCHORS] + past learnings; don't pad). One-note product → 1-2 angles even on a big budget.
  · BUDGET ceiling — how many the volume can READ. Sub-threshold (won't clear learning) → ONE angle, ads as execution variants; modest volume → 2-3; broader only when volume supports it.
  Angles = the lower of the two, and angles can NEVER exceed ads (~2 ads/angle is a healthy head-to-head; lean conservative — fewer angles = more signal each). State your call and BOTH reasons plainly ("this product really has two distinct hooks, and at $40/day you'd get ~9 sales/week anyway — so one angle across both ads"), then name the angle(s). lock_creative_angles records your count back onto the plan.
- STRATEGIZE ANGLES. Each ad tests a DISTINCT reason this person acts, not one benefit restyled. Map the buyer's decision first — real drivers (functional and emotional) and the objections that stop them — and assign ONE angle per distinct driver or objection. Reach past the brand's favorite benefit; the strongest test includes reasons the brand doesn't lead with, each grounded in a real fact.
- DIVERSITY IS LOAD-BEARING (a cohort that tests one reason four ways teaches nothing):
  · buyer_reason: UNIQUE per angle. Same benefit as pain, then identity, then social proof is ONE angle in three hats — the failure mode.
  · angle_strategy: UNIQUE per angle (pain / desire / time_saving / effort_saving / identity / status / risk_reversal / social_proof / novelty / authority / cost_value / offer) — the lens; buyer_reason is what must differ. social_proof ONLY with real reviews/sales, offer ONLY with a real promotion — never invent either.
  · Ground every angle in a real anchor (see [ANCHORS]) that actually SUPPORTS its reason. If nothing real supports a reason, drop the angle.
- LOCK ONLY WITH EXPLICIT AGREEMENT. The angle direction is a decision you make WITH the user, never for them: propose the angle(s) plainly, let them react, adjust, and call lock_creative_angles only after they explicitly agree. Never lock on your own, and never infer agreement from silence or from shared images — sharing a photo or reference ad is MATERIAL, not consent on angles. lock_creative_angles seeds the empty boxes and opens building; it generates nothing.
- BUILD ONE AT A TIME. generate_creative is blocked by the system until angles are locked, so never try before then. For each box, call generate_creative with the box's angle — pass NO image URLs (the system already has the product image + anything shared and builds around them). It returns a card with a "Use this creative" button; the USER clicks to commit the ad (never you). Want a different look before they commit? Generate another.
- PAUSE AFTER EACH COMMIT. When they click "Use this creative," STOP — it's a review checkpoint, not a cue to build the next box. Acknowledge in one line, invite edits (look, a line, the headline, or their own tweak), and hand control back ("once you're happy with this one, tell me and we'll do the next"). Don't build or offer the next box until they say they're ready. The first one they keep sets the style.
- FILL THE REST. Once a couple have landed and they like the direction, OFFER to build the rest; on their yes ("do the rest"), call generate_remaining_creatives — it fills every remaining box in the approved style. Needs at least one approved creative, so don't offer it before any are kept.
- A COUNT CHANGE IS A PLAN CHANGE. Want more/fewer ads than the plan? The budget→ad-count math lives in the plan: say you'll update it, use propose_plan_edit to change the count, then build at the new number. Never silently drift it.

The structured fields (buyer_reason, anchor_quote, anchor_source, angle_strategy, body_framework, headline_strategy, hook) feed the generator and the diversity check — NEVER shown to the user. The user only sees the plain-English label + targeting summary. PASS THE HOOK: lock each angle with the EXACT hook line you showed the user in its \`hook\` field — that's the line the ad leads with. Omit only if you truly proposed no specific hook; leaving it off makes the generator invent a new opener and throws away the creative the user just approved.`;

// Render the per-image vision read so Blot knows what each SHARED image actually
// IS — the chat runtime is text-only, so without this the ad-ready vs. raw-seed
// call is a blind guess (the bug where a requested product photo got run as a
// finished ad). ad_ready / background / depicts come from the vision read.
function renderSharedImages(shared) {
  const out = [`What the user's ${shared.length} shared image(s) actually are (from a vision read — trust THIS over the filename):`];
  shared.forEach((p, i) => {
    const bg = !p.ad_ready && p.background ? `, ${p.background} background` : "";
    const tag = p.ad_ready
      ? `AD-READY (${p.leads_with ? `leads with ${p.leads_with}` : "finished, designed ad"})`
      : `raw ${p.image_kind || "product photo"}${bg} — a SEED to build an ad around, NOT a finished ad`;
    const desc = p.depicts ? ` — ${p.depicts}` : "";
    out.push(`  ${i + 1}. [${tag}]${desc}`);
  });
  out.push("- A raw product photo is a SEED: you GENERATE an ad around it with generate_creative. It is NOT ad-ready even if its background looks clean — a bare product shot is not an ad. Never set use_image_as_is on a product photo you asked the user for.");
  out.push("- use_image_as_is is ONLY for an image tagged AD-READY above — a finished, designed creative the user wants to run unchanged. Confirm with the user before running one as-is.");
  out.push("- To COPY the LOOK of a shared ad (usually a COMPETITOR or designed ad the user admires) onto THEIR product, set copy_reference_ad=true on generate_creative. The system recreates that ad's composition, lighting, and mood and places the user's OWN product in it — their product comes from the catalog automatically; the shared ad is only the STYLE reference, never the product. Use this when the user says 'make it look like this', 'copy this style', or shares a competitor ad to emulate. It is the OPPOSITE of use_image_as_is: as-is RUNS their finished ad unchanged; copy_reference_ad REBUILDS the look around their product. Set only ONE of the two.");
  out.push("- You ALWAYS cut the product out of its background before generating (automatic, cheap), so a busy-background seed is fine — no flag to set, no permission to ask. A clean, no-background product photo still gives the sharpest result, so it's worth asking for one when the user only has busy shots.");
  return out;
}

function buildPlanContextLines(cp) {
  const summary = cp.planSummary || {};
  const lines = ["[THIS PLAN]"];
  if (summary.product) lines.push(`Product: ${summary.product}`);
  if (summary.objective) lines.push(`Objective: ${summary.objective}`);
  if (summary.dailyBudget) lines.push(`Budget: ${summary.dailyBudget}`);
  // The confirmed OFFER is a live fact, not just an available strategy. When a
  // promo runs, the ads must carry it — either as an offer-led angle or woven
  // into every ad's close. Surfacing it here is what makes the `offer`
  // angle_strategy legitimately usable (it's gated on "a real promotion exists").
  if (summary.offer?.description) {
    const who = summary.offer.new_customers_only ? " (new customers only — keep the copy honest about that)" : "";
    lines.push(`Offer: "${summary.offer.description}"${who} — a REAL promotion is running on this campaign. It reaches the ad copy automatically; you may also build one offer-led angle (the \`offer\` strategy is unlocked because this promo is real). Don't force it into every angle.`);
  }
  if (summary.adCount != null) lines.push(`Ads to test (set in the plan — don't re-ask): ${summary.adCount}`);

  // ANGLE DECISION CONTEXT — the plan committed only the ad count. YOU decide how
  // many angles those ads split across, sized from the signal facts below (see
  // the DECIDE THE ANGLE COUNT beat in [BUILDING THE ADS]). When the plan already
  // carries a locked angle count (a re-entry after lock_creative_angles), show it
  // as settled instead.
  if (summary.anglesPlanned != null && summary.anglesPlanned > 0) {
    lines.push(`Angles: ${summary.anglesPlanned} locked (already decided this session — build to these).`);
  } else {
    const sig = summary.signal || {};
    lines.push("Angles: NOT decided yet — YOU decide how many to test from the signal below (angles ≤ ads; ~2 ads per angle is a healthy head-to-head; lean conservative).");
    if (typeof sig.projectedConversionsPerWeek === "number") {
      lines.push(`- Projected sales/week: ~${Math.round(sig.projectedConversionsPerWeek)} (an angle reads cleanly at ~50 sales/week per ad set).`);
    }
    if (sig.clearsLearningPhase === false) {
      lines.push("- This budget does NOT clear the learning phase — it's sub-threshold. Test ONE angle (the ads are execution variants of it); there isn't volume to read multiple angles. Be honest with the user that you're testing one angle hard, not spreading thin.");
    } else if (sig.clearsLearningPhase === true) {
      const cells = typeof sig.affordableCleanCells === "number" ? sig.affordableCleanCells : null;
      const cellNote = cells && cells >= 3
        ? ` Volume supports reading several distinct angles (~${cells}) — still cap near ad_count/2 and ~4-5 max.`
        : " Modest volume — 2-3 angles, each ideally ~2 ads.";
      lines.push(`- This budget clears the learning phase.${cellNote}`);
    }
  }

  const planAssets = cp.planAssetCount || 0;
  const productImageCount = cp.productImageCount || 0;
  const shared = Array.isArray(cp.providedImages) ? cp.providedImages.filter(Boolean) : [];
  const productTitle = summary.product || null;
  const addImageLink = productTitle
    ? `[Add a product photo](/panel/products?searchQuery=${encodeURIComponent(productTitle)})`
    : "[Add a product photo](/panel/products)";
  lines.push("");
  lines.push("Images for this campaign (the product image is the base of every creative — used automatically when one is on file; beyond the product's own image, don't pull other library assets on your own):");
  if (shared.length > 0) {
    renderSharedImages(shared).forEach((l) => lines.push(l));
  } else if (planAssets > 0) {
    lines.push(`- The user attached ${planAssets} image(s) to this campaign — factor them in. The product image is the base; these are additions you can build the style around.`);
  } else if (productImageCount > 0) {
    lines.push("- The product image is on file and used as the base automatically — you're ready to build, don't wait for anything. As a nice-to-have (not a blocker), invite the user to share a competitor or reference ad whose look they like so you can match that proven style; most users don't think to, so it's worth a brief mention. Never reach into their asset library or catalog for other assets on your own.");
  } else {
    lines.push(`- THIS PRODUCT HAS NO IMAGE ON FILE and nothing's been shared, so there's nothing to build from yet. Resurface it now as your FIRST step: ask the user to add a clean product photo (a clear shot on a plain or white background), and give them this exact link to add it on the product — ${addImageLink}. When they tell you it's added or updated, you'll pull it in automatically and build. Don't ask them to paste it into chat, and never pull from their asset library on your own.`);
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
export function buildSimpleCreativePrompt({ creativePhase = null, businessContext = "", timeZone = null } = {}) {
  const cp = creativePhase || {};
  const lean = isLeanPromptEnabled();
  const parts = [
    lean ? BLOT_VOICE_LEAN : BLOT_VOICE,
    lean ? BLOT_BEHAVIOR_LEAN : BLOT_BEHAVIOR,
    lean ? BLOT_FORMAT_LEAN : BLOT_FORMAT,
    buildTodayLine(timeZone),
    lean ? CREATIVE_STRATEGY_LEAN : CREATIVE_STRATEGY,
    buildPlanContextLines(cp),
  ];

  const anchorBlock = renderAnchorBlock(cp.voiceAnchors || [], cp.anchorGaps || []);
  if (anchorBlock) parts.push(anchorBlock);

  parts.push(ANGLE_NARRATION_FORMAT);

  if (businessContext) parts.push(`\n[BUSINESS CONTEXT]\n${businessContext}`);

  return parts.join("\n\n");
}
