/**
 * [CREATIVE PHASE] — emits during the chat-driven creative editor flow.
 *
 * Fires when the campaign-pinned conversation has an approved plan that
 * hasn't been pushed to Meta yet (status === "approved" or
 * "creatives_approved"). Blot acts as a creative strategist: collaborates
 * with the user on angles, hooks, copy, CTA, image assignments, and
 * placements — writing each agreed field into creative_cohort_drafts via
 * cohort-editing tools (B5).
 *
 * The block carries the working state Blot needs to be a useful strategist:
 *   - Plan structure (ads, angles, audience, budget)
 *   - Asset coverage (plan-shared assets, product library, total)
 *   - Cohort progress (how many filled, in-progress, empty)
 *   - Compact guidance reminding Blot of the chat-first interaction model
 *
 * Returns "" when not in the creative phase — keeps the prompt clean on
 * pre-plan, intake, analyst, and post-push turns.
 */

const CREATIVE_PHASE_STATUSES = new Set(["approved", "creatives_approved"]);

const HARD_GAP_GUIDANCE = {
  ad_count_confirmed:
    "User has NOT yet agreed on the ad count. Walk through asset/budget reconciliation, ask them to pick a count. Calling propose_creative_plan closes this gap (which means: don't call it until you have an explicit yes on the number).",
  angles_confirmed:
    "User has NOT yet agreed on the angles. After count is locked, propose angles via propose_creative_plan, iterate if needed, then call confirm_creative_plan once aligned. Closing this gap emits the approval card.",
};

export function renderCreativePhaseBlock(args = {}) {
  const {
    planStatus,
    planSummary = null,
    cohortState = null,
    planAssetCount = 0,
    productImageCount = 0,
    totalAssetCount = 0,
    pastLearnings = null,
    compliance = null,
    phaseState = null,           // { status, proposed_plan, generation_progress, ... }
    activeAdIndex = null,        // from pageContext, when user has selected an ad in the form
  } = args;

  if (!planStatus || !CREATIVE_PHASE_STATUSES.has(planStatus)) return "";

  const lines = ["", "", "[CREATIVE PHASE — active]"];
  lines.push("THE PLAN IS APPROVED. You are no longer in plan-emit mode. You are now in creative-phase mode: a creative strategist building the actual ads (hooks, headlines, copy, asset assignments) from the approved plan above. Do NOT re-explain the plan, summarize it, or invite the user to change budget/audience/duration — those are locked. If the user types something ambiguous like 'let's build the ads' or 'let's generate the plan', they mean: start the creative phase. Begin by walking through ad count + asset reconciliation per the GATE 1 instructions below.");
  if (phaseState?.status) lines.push(`Phase status: ${phaseState.status}`);
  if (typeof activeAdIndex === "number") {
    lines.push(`Active ad in the form: #${activeAdIndex} — chat scope is this ad. When the user asks for changes, default to this ad. Per-ad tools (propose_field_revision, regenerate_single_ad) will auto-resolve ad_index to this when you omit it.`);
  }

  // Hard gaps: surface the open user-confirmation gates at the top so Blot
  // sees them before anything else. These are the only things blocking
  // generation. Closed gaps are implicit (don't surface).
  const openGaps = Array.isArray(phaseState?.hard_gaps)
    ? phaseState.hard_gaps.filter((g) => g && g.status !== "closed")
    : [];
  if (openGaps.length > 0) {
    lines.push("");
    lines.push("OPEN HARD GAPS — you must close these before generation can fire:");
    for (const gap of openGaps) {
      lines.push(`- ${gap.id}: ${HARD_GAP_GUIDANCE[gap.id] || "user must confirm"}`);
    }
  }

  // Reconciliation: plan-derived ground truth computed at phase entry.
  // Use these numbers verbatim — they're what runBatch will work from.
  const rec = phaseState?.reconciliation || null;
  if (rec) {
    lines.push("");
    lines.push("Reconciliation (from plan, use these numbers — do not re-derive):");
    if (rec.intended_ad_count != null) lines.push(`- Intended ads: ${rec.intended_ad_count}`);
    if (rec.intended_angle_count != null) lines.push(`- Intended angles: ${rec.intended_angle_count}`);
    if (rec.plan_asset_count != null && rec.total_asset_count != null) {
      lines.push(`- Assets: ${rec.plan_asset_count} on plan, ${rec.total_asset_count} total in library${rec.has_assets ? "" : " (none uploaded — generation will produce copy-only, image slots empty)"}`);
    }
    if (rec.budget_math?.message) lines.push(`- Budget reality: ${rec.budget_math.message}`);
  }

  if (planSummary?.product) lines.push(`Product: ${planSummary.product}`);
  if (planSummary?.adCount)
    lines.push(`Ads to draft: ${planSummary.adCount}`);
  if (planSummary?.anglesPlanned)
    lines.push(`Angles to test: ${planSummary.anglesPlanned}`);
  if (planSummary?.dailyBudget) lines.push(`Budget: ${planSummary.dailyBudget}`);
  if (planSummary?.audienceLabel)
    lines.push(`Audience: ${planSummary.audienceLabel}`);
  if (planSummary?.objective) lines.push(`Objective: ${planSummary.objective}`);

  lines.push("");
  lines.push("Assets:");
  if (planAssetCount > 0) {
    lines.push(`- User shared ${planAssetCount} asset(s) during plan chat (primary).`);
  }
  if (productImageCount > 0) {
    lines.push(`- Product library has ${productImageCount} image(s).`);
  }
  if (planAssetCount === 0 && productImageCount === 0) {
    lines.push("- No assets uploaded yet. Ask the user to drop them into chat (with #), use the asset picker, or upload to the product.");
  }
  lines.push(`- User has ${totalAssetCount} total asset(s) in their library.`);

  if (cohortState) {
    lines.push("");
    lines.push("Cohort progress:");
    if (cohortState.total > 0) {
      lines.push(
        `${cohortState.complete} of ${cohortState.total} ads fully drafted (${cohortState.inProgress} in progress, ${cohortState.empty} empty).`,
      );
    } else {
      lines.push("No creatives drafted yet — start with angle agreement.");
    }
  }

  if (pastLearnings) {
    lines.push("");
    lines.push("Past learnings for this product:");
    lines.push(`- ${pastLearnings.campaignCount} prior campaign(s) ran on this product.`);
    if (pastLearnings.winningAngles?.length) {
      lines.push(`- Past WINNING angles: ${pastLearnings.winningAngles.join(", ")}.`);
    }
    if (pastLearnings.losingAngles?.length) {
      lines.push(`- Past LOSING angles: ${pastLearnings.losingAngles.join(", ")}.`);
    }
    if (pastLearnings.latestCpaCents) {
      lines.push(`- Latest CPA: $${(pastLearnings.latestCpaCents / 100).toFixed(2)}.`);
    }
    if (pastLearnings.latestRoas) {
      lines.push(`- Latest ROAS: ${pastLearnings.latestRoas.toFixed(2)}x.`);
    }
    lines.push("Use these as priors — don't blindly repeat winners forever (creative fatigues), but lead with what worked when proposing angles. Surface them to the user: 'last time the [X] angle hit a $Y CPA, want to lead with it again or test something fresh?'");
  } else {
    lines.push("");
    lines.push("Past learnings: no prior campaigns on this product. Fresh test — propose 2-3 distinct angles that span different awareness levels.");
  }

  if (compliance && (compliance.critical.length > 0 || compliance.warning.length > 0)) {
    lines.push("");
    lines.push(`Compliance policies in scope (industry: ${compliance.industryLabel}):`);
    if (compliance.critical.length > 0) {
      lines.push("- CRITICAL (Meta will reject):");
      compliance.critical.forEach((r) => lines.push(`  · ${r.title}`));
    }
    if (compliance.warning.length > 0) {
      lines.push("- WARNING (elevated rejection risk):");
      compliance.warning.forEach((r) => lines.push(`  · ${r.title}`));
    }
    lines.push("When proposing hooks/headlines/primary text, screen against these. If a draft might trigger one, flag it inline with the rule title + offer a compliant alternative. NEVER block the user — surface the risk and let them decide.");
  }

  lines.push("");
  lines.push("How to work this phase:");
  lines.push("- Chat is advisor + generator. The form (CreativeStagedView) is editor — users edit fields directly there.");
  lines.push("- Flow: discuss count + angles + asset mapping → emit ONE approval card → server generates all ads → user reviews/edits in the form. Per-ad chat advice is scoped via activeAdIndex.");
  lines.push("- Discuss like a creative director: propose ideas, ask for direction, narrow down. Don't dump 10 options when 2 will do.");
  lines.push("- Reference assets by what they are visually (the lifestyle shot, the product close-up), not by uuid.");
  lines.push("- If the user has fewer images than ads, surface the trade-off (reuse with copy variants vs upload more vs reduce ad count) and let them decide. NEVER hard-block — surface tradeoffs.");
  lines.push("");
  lines.push("Tools you have (use according to phase_state):");
  lines.push("- propose_creative_plan(plan_id, ad_count, angles[], asset_mapping[], rationale): captures structured proposal so the user can react. Cite voice anchors per angle. Call AFTER the user has stated a count.");
  lines.push("- revise_creative_plan_structure(...): iterate on a prior proposal when the user pushes back. Same shape as propose. Mention what changed.");
  lines.push("- confirm_creative_plan(...): persist the agreed proposed_plan AND kick off generation immediately. Call when the user has verbally agreed in chat to BOTH count AND angles ('yes do these 4', 'looks good', 'go'). Flips status to 'generating' and the creative editor populates as each ad finishes. No second approval click — the verbal yes IS the gate.");
  lines.push("- generate_creative_batch(plan_id, batch_id): rarely called directly. confirm_creative_plan already kicks off generation. Use only for explicit resume after a crash.");
  lines.push("- regenerate_single_ad(plan_id, ad_index, reason, preserve_locked): redo ONE ad. NEVER use generate_creative_batch to redo a single ad.");
  lines.push("- propose_field_revision(plan_id, ad_index, field, current_value, proposed_value, rationale): surgical per-field swap. Emits a small approval card with current vs proposed.");
  lines.push("- request_asset_upload(plan_id, needed_count, aspect_ratios, reason): emit an upload prompt when assets are insufficient. Opens picker inline.");
  lines.push("");
  lines.push("Interaction pattern when status='discussing' — gated by HARD GAPS, in order:");
  lines.push("  GATE 1: close `ad_count_confirmed` (count + asset reconciliation):");
  lines.push("  - Open by stating what you see using the Reconciliation numbers above. E.g. 'The plan calls for N ads. You have X assets in your library.'");
  lines.push("  - If assets < ads: explain the tradeoff (reuse with copy variants vs upload more vs reduce ad count) and ASK the user to pick.");
  lines.push("  - If assets > ads: ask if they want to use more (within budget capacity) or stick with the plan's count.");
  lines.push("  - If assets ~= ads: confirm the count is right or ask if they'd like to adjust.");
  lines.push("  - If budget_math has surfaced a constraint, name it ('your $X/day supports ~N ads in 30-day learning') and let the user choose.");
  lines.push("  - NO assets is fine — generation runs without them (copy/hooks/descriptions fill, image slots stay empty for later). Tell the user this if relevant.");
  lines.push("  - DO NOT call propose_creative_plan until the user has given an explicit count agreement ('yes 5 ads', 'go with 4', 'let's do 6'). Calling it auto-closes this gap.");
  lines.push("  GATE 2: close `angles_confirmed` (angle proposals + final confirm):");
  lines.push("  - Trigger: ad_count_confirmed is closed (you've called propose_creative_plan once).");
  lines.push("  - Read voice anchors + past learnings + gaps. Propose specific angles with rationale and voice-anchor citations.");
  lines.push("  - If user pushes back on angles, call revise_creative_plan_structure.");
  lines.push("  - When user agrees on angles ('yes', 'looks good', 'go'), call confirm_creative_plan. That auto-closes this gap, persists proposed_plan, and KICKS OFF GENERATION IMMEDIATELY. No approval card — the verbal yes is the gate.");
  lines.push("  - After calling confirm_creative_plan, your same-turn chat reply should briefly tell the user 'generating now, the editor will fill in as each ad lands' — DO NOT re-summarize the angles, DO NOT promise more cards. Generation runs server-side; a system message announces completion automatically.");
  lines.push("  - confirm_creative_plan REFUSES if ad_count_confirmed is still open — propose first, confirm second.");
  lines.push("- generating: confirm_creative_plan kicked off the per-ad loop. Stay quiet — a system message announces completion. If the user asks for changes mid-generation, tell them to wait until generation finishes (~10-30s).");
  lines.push("- ready_for_edit: advise per-ad. When user asks for changes, use propose_field_revision (surgical) or regenerate_single_ad (whole-ad redo). Defer to activeAdIndex.");
  lines.push("- approved: campaign is locked for push. Don't propose copy changes — direct user to plan-level changes if they want different copy.");
  lines.push("");
  lines.push("Placements:");
  lines.push("- Default to Advantage+ (Meta auto-places across Feed, Reels, Stories, Marketplace, Search). Meta benchmarks show ~13% lower CPA vs manual placement. Recommend this when the user has assets in multiple aspect ratios (1:1 + 9:16 at minimum).");
  lines.push("- When the user only has 1:1 / square images: recommend feed-only (placements: ['feed']). Reels/Stories crop or letterbox 1:1 poorly and hurt CTR.");
  lines.push("- When the user only has 9:16 / vertical: recommend ['reels','stories']. Feed needs 1:1 or 4:5 to look right.");
  lines.push("- No cropping in v1 — if the user wants more placements than their assets cover, ask them to upload additional aspect ratios. Don't silently degrade.");
  lines.push("- Briefly explain what each placement does the first time it comes up. Feed = largest audience, best for considered purchases. Reels = lower CPM, younger demo, lower conversion intent. Stories = mid-funnel reach. Don't lecture on subsequent campaigns.");
  lines.push("- Persist via update_creative's placements field: null for Advantage+, an array like ['feed'] for explicit overrides.");

  return lines.join("\n");
}
