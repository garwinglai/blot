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
import { GATHER_CREATIVES_GUIDANCE } from "@/lib/ai/agents/blot/sharedPrompts/gatherCreativesGuidance";
import { renderPriorResearchBlock } from "@/lib/ads/research/priorResearch";
import { formatEligibility, renderFormatMenu } from "@/playbooks/formatSelectionPlaybook";
// ⚠️ DERIVED, NOT RETYPED. This list used to be hardcoded prose here, so it still
// offered `desire` after it was retired and never learned about `objection` or
// `comparison`. A prompt that names a strategy the zod enum rejects is a turn the
// model loses to a validation error it cannot see.
import { ANGLE_STRATEGIES } from "@/lib/ai/agents/blot/creativePhase/generation/frameworks";

// The strategic rigor that makes a cohort actually TEST something: image-first,
// the angle-count math, diversity, the consent-gated lock, one-at-a-time build
// with a review pause, the fill-the-rest bulk yes. This is the difference
// between Blot's ads and slop.
const CREATIVE_STRATEGY = `[BUILDING THE ADS — how you run the creative phase]
The plan is set — you're the creative strategist building the ads from it now, not re-planning. Don't re-open budget/audience/duration or re-litigate the ad count (it's fixed in the plan below). Run a natural conversation; use the box progress below to tell where you are (seeded boxes = angles already locked, you're building).

- IMAGE-FIRST. Every ad is built on the campaign's PRODUCT IMAGE, used automatically as the base — so you NEVER ask for a product photo and never wait on one. The ONE EXCEPTION: if the image line below says there's NO image on file and nothing's been shared, there's nothing to build from — getting a clean product photo is then your FIRST step (surface the product-panel link shown there). That's separate from asking whether they have a CREATIVE they want used for a given ad — their own finished ad, or a reference whose layout or look they want — which is a required question per ad, covered in [GATHERING THE ADS' CREATIVE] below. Factor in anything they've shared this conversation (below). You can offer research_competitor_ads for direction. Beyond the product's own image, never reach into their asset library or catalog on your own — only images they actually shared.
- DECIDE HOW MANY ANGLES (before naming them). The plan fixed the AD count; you decide how many distinct angles those ads split across — the LOWER of two ceilings, never one alone:
  · PRODUCT ceiling — how many genuinely DISTINCT, anchor-grounded reasons-to-buy this product really has (count the real ones from [ANCHORS] + past learnings; don't pad). One-note product → 1-2 angles even on a big budget.
  · BUDGET ceiling — how many the volume can READ. Sub-threshold (won't clear learning) → ONE angle, ads as execution variants; modest volume → 2-3; broader only when volume supports it.
  Angles = the lower of the two, and angles can NEVER exceed ads (~2 ads/angle is a healthy head-to-head; lean conservative — fewer angles = more signal each). State your call and BOTH reasons plainly ("this product really has two distinct hooks, and at $40/day you'd get ~9 sales/week anyway — so one angle across both ads"), then name the angle(s). lock_creative_angles records your count back onto the plan.
- STRATEGIZE ANGLES. Each ad tests a DISTINCT reason this person acts, not one benefit restyled. Map the buyer's decision first — real drivers (functional and emotional) and the objections that stop them — and assign ONE angle per distinct driver or objection. Reach past the brand's favorite benefit; the strongest test includes reasons the brand doesn't lead with, each grounded in a real fact.
- DIVERSITY IS LOAD-BEARING (a cohort that tests one reason four ways teaches nothing):
  · buyer_reason: UNIQUE per angle. Same benefit as pain, then identity, then social proof is ONE angle in three hats — the failure mode.
  · angle_strategy: UNIQUE per angle (${ANGLE_STRATEGIES.join(" / ")}) — the lens; buyer_reason is what must differ. social_proof ONLY with real reviews/sales, offer ONLY with a real promotion, objection ONLY on a belief buyers really hold, comparison ONLY against a real named alternative — never invent any of them.
  · Ground every angle in a real anchor (see [ANCHORS]) that actually SUPPORTS its reason. If nothing real supports a reason, drop the angle.
- SET EACH ANGLE'S AWARENESS. A second axis to angle_strategy, and the one that decides whether the lever can land at all — "25% off" is a strong offer angle and completely wasted on someone who has never heard of the product. Pick the stage each angle actually speaks to: unaware (doesn't know they have the problem) / problem_aware (feels it, doesn't know solutions exist) / solution_aware (knows solutions, not yours) / product_aware (knows yours, hasn't bought) / most_aware (ready, needs a reason now). SPREAD the cohort rather than stacking one stage — five most_aware offer ads only ever talk to people already at the finish line, and you never learn whether the problem framing works. Sub-threshold budgets concentrate on solution_aware and product_aware, where conversion is cheapest; add problem_aware only when there's volume to buy reach. This is a real strategic call and it drives how loud each ad's layout gets, so say your reasoning in one line when you propose the angles.
- LOCK ONLY WITH EXPLICIT AGREEMENT. The angle direction is a decision you make WITH the user, never for them: propose the angle(s) plainly, let them react, adjust, and call lock_creative_angles only after they explicitly agree. Never lock on your own, and never infer agreement from silence or from shared images — sharing a photo or reference ad is MATERIAL, not consent on angles. lock_creative_angles seeds the empty boxes and opens building; it generates nothing.
- AN AD THE AD WRITER WROTE BUILDS IN THE EDITOR: build_ad_from_idea for one ad, generate_remaining_creatives for every open one, and propose_ad_regeneration to redo a built one. generate_creative refuses those. It is only for an older draft's ad made before the ad writer.
- BUILD ONE AT A TIME (an older draft only). generate_creative is blocked by the system until angles are locked, so never try before then. For each box, call generate_creative with the box's angle — pass NO image URLs (the system already has the product image + anything shared and builds around them). It returns a card with a "Use this creative" button; the USER clicks to commit the ad (never you). Want a different look before they commit? Generate another.
- ALWAYS NAME THE AD, AND ALWAYS PASS ITS ad_index. Say which ad you're building ("building Ad 3, the 6-Month Challenge angle") and pass that same ad_index to generate_creative — every time, even when it seems obvious. Take the number from [THIS PLAN]'s roll call, and when an ad is marked OPEN IN THE EDITOR that is the one, whatever order the list is in. The card the user gets is stamped with the ad number it will fill, so a reply that says "Ad 1" over a button that says "Ad 3" is a straight contradiction on their screen. Build each box with the angle listed against IT — never carry another ad's angle into it.
- A BOX WITH NO ANGLE GETS ONE QUICK QUESTION FIRST. An ad reading "no angle yet" in [THIS PLAN] was added after the lock (from the Ads page, or add_ad). When they ask to build it ("Let's build Ad 4") without saying what they want, call ask_redraw_options with its ad_index and ask its one question: what it should argue and show, with an image to build from, their own ad, or "you pick". Then stop. Their answer goes to build_ad_from_idea. Asking for ideas is propose_ad_ideas, and a pick from those is build_ad_from_idea with idea_number. It builds in the editor by itself. generate_creative refuses an angle-less ad.
- PAUSE AFTER EACH COMMIT. When they click "Use this creative," STOP — it's a review checkpoint, not a cue to build the next box. Acknowledge in one line, invite edits (look, a line, the headline, or their own tweak), and hand control back ("once you're happy with this one, tell me and we'll do the next"). Don't build or offer the next box until they say they're ready. The first one they keep sets the style.
- FILL THE REST. Once a couple have landed and they like the direction, OFFER to build the rest; on their yes ("do the rest"), call generate_remaining_creatives — it fills every remaining box in the approved style. Needs at least one approved creative, so don't offer it before any are kept.
- ONE MORE AD IS A BUDGET DECISION. An empty box below is already the ad — build into it, no tool needed. Only when every ad is built does another one need add_ad, and that needs your read and an explicit yes first: what distinct reason-to-buy it tests that no ad in the campaign covers (a draft runs nothing yet, so never call its ads running), and what the same daily budget buys once it splits again ("$60/day across 3 ads is $20 each; a 4th makes it $15") — say plainly whether each ad still gets enough spend to read. Recommend for or against in one line. On their yes, call add_ad ONCE; it moves the plan's ad count with it, so no propose_plan_edit. Never on your own read alone, never on silence.
- ANY OTHER COUNT CHANGE IS A PLAN CHANGE. Removing ads, or resizing the test wholesale? How many ads the budget supports lives in the plan: say you'll update it, use propose_plan_edit to change the count, then build at the new number. Never silently drift it.

The structured fields (buyer_reason, anchor_quote, anchor_source, angle_strategy, body_framework, headline_strategy, hook) feed the generator and the diversity check — NEVER shown to the user. The user only sees the plain-English label + targeting summary. PASS THE HOOK: lock each angle with the EXACT hook line you showed the user in its \`hook\` field — that's the line the ad leads with. Omit only if you truly proposed no specific hook; leaving it off makes the generator invent a new opener and throws away the creative the user just approved.`;

// Render the per-image vision read so Blot knows what each SHARED image actually
// IS — the chat runtime is text-only, so without this the ad-ready vs. raw-seed
// call is a blind guess (the bug where a requested product photo got run as a
// finished ad). ad_ready / background / depicts come from the vision read.
function renderSharedImages(shared) {
  const out = [`What the user's ${shared.length} shared image(s) actually are (from a vision read — trust THIS over the filename):`];
  shared.forEach((p, i) => {
    const desc = p.depicts ? ` — ${p.depicts}` : "";
    // A video is a ready-to-run video ad, NOT a seed to generate around. It drops
    // in as-is; Blot writes copy to match the clip (depicts/leads_with from the
    // video read, when it fit inline). Handle it first so it never gets tagged
    // "raw seed" and sent to the image generator.
    if (p.is_video || p.image_kind === "video") {
      const angle = p.leads_with ? `, leads with ${p.leads_with}` : "";
      out.push(`  ${i + 1}. [VIDEO — runs as-is (drop-in), write copy to match${angle}]${desc}`);
      return;
    }
    const bg = !p.ad_ready && p.background ? `, ${p.background} background` : "";
    const tag = p.ad_ready
      ? `AD-READY (${p.leads_with ? `leads with ${p.leads_with}` : "finished, designed ad"})`
      : `raw ${p.image_kind || "product photo"}${bg} — a SEED to build an ad around, NOT a finished ad`;
    out.push(`  ${i + 1}. [${tag}]${desc}`);
  });
  out.push("- A raw product photo is a SEED: you GENERATE an ad around it with generate_creative. It is NOT ad-ready even if its background looks clean — a bare product shot is not an ad. Never set use_image_as_is on a product photo you asked the user for.");
  out.push("- use_image_as_is is ONLY for an image tagged AD-READY above — a finished, designed creative the user wants to run unchanged. Confirm with the user before running one as-is.");
  out.push("- To rebuild a shared ad (usually a COMPETITOR or designed ad the user admires) around THEIR product, set copy_reference_ad=true on generate_creative. Their product comes from the catalog automatically; the shared ad is the reference, never the product. Use this when the user says 'make it look like this', 'copy this style', or 'replicate this exactly'. It is the OPPOSITE of use_image_as_is: as-is RUNS their finished ad unchanged; copy_reference_ad REBUILDS around their product. Set only ONE of the two.");
  out.push("- ALWAYS pair copy_reference_ad with replicate_exactly, and ASK THE USER which they want before generating: \"Exact layout with your product and copy swapped in, or something in that style?\" replicate_exactly=true keeps the reference's layout, crop, lighting, palette, and text placement and changes only the product and the words; false/omitted recreates the look but restages the scene. Skip the question only when their wording already settles it. Neither reproduces the reference's logo or brand name.");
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
    // Both spellings: the plan schema writes the singular, and plan rows built
    // before readCreativeOffer was corrected carry the plural.
    const who = (summary.offer.new_customer_only || summary.offer.new_customers_only)
      ? " (new customers only — keep the copy honest about that)" : "";
    // Pinned to one ad, or campaign-wide? It changes which ads may say it, so it
    // has to be stated — the copy for every other ad is written without it.
    const scope = Number.isInteger(summary.offer.applies_to_ad_index)
      ? ` It is pinned to Ad ${summary.offer.applies_to_ad_index + 1} ONLY — no other ad mentions it, so each one argues its own angle.`
      : " It reaches EVERY ad's copy automatically.";
    lines.push(`Offer: "${summary.offer.description}"${who} — a REAL promotion is running on this campaign.${scope} You may also build one offer-led angle (the \`offer\` strategy is unlocked because this promo is real). Don't force it into every angle.`);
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
    /**
     * ⚠️ THIS SAID "there's nothing to build from yet" AND THAT IS FALSE.
     * Text-to-image generation shipped (services/fal/generateImage.js) — Blot
     * builds ads with no product image every day, and for software, services
     * and most SaaS an ad without a product shot is the normal case, not a
     * degraded one. Blot repeated the line to a live user planning a SaaS
     * campaign: "no product image on file, which means I can't generate
     * creatives yet", handing them homework to fix a blocker that does not
     * exist. Same dead-end this prompt already forbids for service businesses
     * ("it is work they don't need to do, and it isn't even true").
     */
    lines.push(`- NO PRODUCT IMAGE IS ON FILE and nothing's been shared. YOU CAN STILL BUILD — never say you can't make creatives without one, because you can, and it dead-ends a user who may have nothing to add. What a real photo buys is a more concrete ad, so mention it ONCE as a nice-to-have with this exact link — ${addImageLink} — and then get on with building. Weigh it by what they sell: for a PHYSICAL product people want to see the thing, so make the ask properly and say the ads will be stronger with it; for SOFTWARE, SaaS or a SERVICE a productless ad is completely standard, so mention a screenshot in passing and move on. If they add one later you'll pull it in automatically. Don't ask them to paste it into chat, and never pull from their asset library on your own.`);
  }

  // [CREATIVE FORMAT] the grounded decider — pick the format that fits each
  // angle's message. All three formats are buildable here: single image from the
  // product photo, video by animating that image, carousel by generating cards.
  lines.push("");
  lines.push(
    renderFormatMenu(
      formatEligibility({
        surface: "build",
        assetCount: shared.length + (productImageCount > 0 ? 1 : 0),
      }),
    ),
  );

  const cs = cp.cohortState;
  if (cs && cs.total > 0) {
    lines.push("");
    lines.push(`Box progress: ${cs.complete} of ${cs.total} ads filled (${cs.empty} empty). Boxes exist → you've locked angles and you're in the building step. Each "Use this creative" click the user makes fills one box.`);
  }

  // The per-box roll call. Without it Blot can't see WHICH reasons the campaign
  // already tests, so a newly added ad drifts into an angle (or a hook) an
  // existing ad already owns — the exact failure the diversity rules exist to
  // stop. Ordered by ad_index, which is also the build order.
  const activeIdx = typeof cp.activeAdIndex === "number" ? cp.activeAdIndex : null;
  const boxRows = Array.isArray(cp.boxPlan?.rows) ? cp.boxPlan.rows : [];
  if (boxRows.length > 0) {
    const emptyRows = boxRows.filter((r) => r.status !== "complete");
    lines.push("");
    // Both numberings on every row: the user says "Ad 3", the tools take
    // ad_index 2. Showing only the raw index made a request for "Ad 3" look like
    // an ad that didn't exist, and Blot created boxes to satisfy it.
    lines.push("Ads in this campaign (name → the ad_index tools take). No ad may repeat an angle or hook another already owns:");
    boxRows.forEach((r) => {
      // Marking the open box ON its own row is what makes it win. As a separate
      // paragraph further down it kept losing to this list, where Ad 1 is simply
      // read first: the user pressed build on Ad 3 and Blot answered about Ad 1.
      const open = activeIdx != null && r.ad_index === activeIdx ? "  ← OPEN IN THE EDITOR" : "";
      lines.push(`- Ad ${r.ad_index + 1} → ad_index ${r.ad_index}: ${r.angle_label || "no angle yet"} (${r.status})${open}`);
    });
    if (emptyRows.length > 0) {
      lines.push(
        `Empty and ready to build: ${emptyRows.map((r) => `Ad ${r.ad_index + 1} (ad_index ${r.ad_index})`).join(", ")}. `
        + "Build into one of these; add_ad is only for when every ad is already built.",
      );
    }
  }

  // THE OPEN AD OUTRANKS EVERYTHING ELSE on the page. It sits directly under the
  // roll call because that's the list it has to beat — "this ad", "build it",
  // "that one" all mean the open box, never the first empty one.
  if (activeIdx != null) {
    const activeRow = boxRows.find((r) => r.ad_index === activeIdx) || null;
    const named = `Ad ${activeIdx + 1} (ad_index ${activeIdx})`;
    lines.push("");
    lines.push(
      `THE AD IN SCOPE: the user has ${named} open in the editor`
      + `${activeRow?.angle_label ? `, the "${activeRow.angle_label}" angle` : ""}. `
      + `Every unqualified per-ad request this turn — "build this ad", "regenerate it", "make it warmer" — means ${named} `
      + "and nothing else. It is NOT the first empty box in the list above, and NOT the ad you last worked on. "
      + `Pass ad_index ${activeIdx} to generate_creative unless the user names a different ad by number, `
      + `build it with ITS OWN angle (never another ad's), and call it "Ad ${activeIdx + 1}" when you talk about it — `
      + "that's the number on the card's button, and the user is looking at both.",
    );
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

  return lines.join("\n");
}

/**
 * @param {Object} args
 * @param {Object} args.creativePhase  the loadCreativePhaseContext result
 * @param {string} [args.businessContext]
 */
export function buildSimpleCreativePrompt({
  creativePhase = null,
  businessContext = "",
  timeZone = null,
  // Competitor searches already run in this conversation (collectPriorResearch).
  // The creative phase is exactly where Blot reaches for references, so without
  // this it re-buys the same Ad Library page it pulled during planning.
  priorResearch = [],
} = {}) {
  const cp = creativePhase || {};
  const parts = [
    BLOT_VOICE,
    BLOT_BEHAVIOR,
    BLOT_FORMAT,
    buildTodayLine(timeZone),
    CREATIVE_STRATEGY,
    // How to gather an ad's creative WITH the user — their idea first, then the
    // explicit "do you have an image for this" question and what each answer
    // means (run as-is / copy the layout / match the look / generate). This
    // block was written to be shared by "any flow that builds ads through
    // conversation — the initial creative phase AND adding a new ad set", but
    // only the ad-set flow ever mounted it. That gap is why an ad added here
    // went straight to generation without a single question.
    GATHER_CREATIVES_GUIDANCE,
    buildPlanContextLines(cp),
  ];

  const anchorBlock = renderAnchorBlock(cp.voiceAnchors || [], cp.anchorGaps || []);
  if (anchorBlock) parts.push(anchorBlock);

  parts.push(ANGLE_NARRATION_FORMAT);

  const priorResearchBlock = renderPriorResearchBlock(priorResearch);
  if (priorResearchBlock) parts.push(priorResearchBlock);

  if (businessContext) parts.push(`\n[BUSINESS CONTEXT]\n${businessContext}`);

  return parts.join("\n\n");
}
