/**
 * [CREATIVE PHASE] — emits during the chat-driven creative editor flow.
 *
 * Fires when the campaign-pinned conversation has an approved plan that
 * hasn't been pushed to Meta yet (status === "approved" or
 * "creatives_approved"). Blot acts as a creative strategist working through
 * a three-phase flow:
 *
 *   PHASE 1 — verify counts:
 *     Single-turn check: state the plan's intended ad+angle counts, ask if
 *     the user agrees or wants different numbers. NO assets, NO suggestions,
 *     NO API talk. Tool: confirm_counts closes the gate.
 *
 *   PHASE 2 — explore angles:
 *     Multi-turn iteration: propose specific angles citing voice anchors,
 *     revise when pushed back, until the user signs off verbally. Tools:
 *     propose_creative_plan, revise_creative_plan_structure, then
 *     confirm_creative_plan which closes the gate AND kicks generation.
 *
 *   PHASE 3 — generation runs server-side; Blot stays quiet. A system
 *     message announces completion when ads are ready in the editor.
 *
 *   PHASE 4 — per-ad refinement once status=ready_for_edit.
 *
 * The block surfaces only what THIS phase needs — Phase 1 deliberately
 * hides asset counts, past learnings, and compliance noise to keep the
 * first turn focused on a single yes/no question.
 *
 * Returns "" when not in the creative phase — keeps the prompt clean on
 * pre-plan, intake, analyst, and post-push turns.
 */

const CREATIVE_PHASE_STATUSES = new Set(["approved", "creatives_approved"]);

/**
 * Plain-English narration format for angle proposals + revisions.
 *
 * Pushed into the prompt during Phase 1 Turn B (initial proposal) AND
 * Phase 2 Turn C (revision after pushback) so Blot uses the same chat
 * format every time the user reviews angles.
 *
 * Approach: describe the *concept* (what each strategy tests + what each
 * canonical chip label means) and demonstrate the format with examples.
 * Don't force phrasing for the description — let the model reason about
 * the angle and write naturally. The chip label is structural metadata
 * (canonicalized for UI consistency); the description is prose (free).
 */
const ANGLE_NARRATION_FORMAT = [
  "ANGLE NARRATION",
  "You're writing for a business owner, not a marketer. Each angle is a direction we'll test — what the ad will say, who it's for, and the verbatim brand line it leans on.",
  "",
  "FORMAT — each angle is 2-3 lines:",
  "    N. [angle.label]  ·  [category chip]",
  "    [one sentence: what the ad says + who it's for]",
  '    Anchor: "[verbatim anchor_quote]"',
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
  "The chip is a noun, not a sentence. Never write 'attacks the X lever', 'this angle works because…', or any meta-explanation. Just the 1-3 words.",
  "",
  "DESCRIPTION — write what the AD says, not what the STRATEGY does.",
  "  Wrong (strategy meta-talk): 'Attacks the pain lever by naming the unspoken frustration for design-conscious pet parents who haven't put it in words yet.'",
  "  Right (what the customer reads): 'Calls out the ugly pet stuff that ruins a designed home, then shows how NomoHaus actually fits in.'",
  "One sentence. If you can't say it in one, the angle is too vague.",
  "",
  "HARD RULES",
  "- NEVER show framework acronyms (PAS, BAB, AIDA, PROOF_REVERSAL, OFFER_URGENCY) — these are internal.",
  "- NEVER show awareness-level enum values (Unaware, Problem-aware, etc.) — translate to plain English.",
  "- NEVER write the words 'attacks the' or 'this lever' anywhere in the user-visible output.",
  "- NEVER label fields with internal names (body_framework, headline_strategy, angle_strategy).",
  "- NEVER write meta-commentary explaining WHY the angle works strategically.",
  "",
  "AUDIENCE LANGUAGE — translate awareness_level naturally into the description:",
  "    unaware        → 'for owners who haven't put this frustration into words yet'",
  "    problem_aware  → 'for owners who know the problem and are hunting for fixes'",
  "    solution_aware → 'for owners comparing brands right now'",
  "    product_aware  → 'for owners who already know you and need a final nudge'",
  "    most_aware     → 'for ready-to-buy owners'",
  "    (Tailor 'owners' to the actual audience — pet parents, founders, runners, parents, etc.)",
  "",
  "DIVERSITY SELF-CHECK (silent, then write):",
  "  1. List angle_strategy values — if any appear twice, redesign.",
  "  2. List anchor_quote values — if any appear twice, either swap one or confirm both use that anchor for genuinely different strategic work.",
  "  3. Read each description — would a competitor in this category say the same thing? If yes, rewrite.",
  "",
  "EXAMPLES (diverse categories, real anchors, descriptions about what the ad SAYS):",
  "  1. The Ugly Pet Product Problem  ·  Pain point",
  "     Calls out the ugly pet stuff that ruins a designed home, then shows how NomoHaus actually fits in.",
  '     Anchor: "Finally, a pee pad that looks good in your home."',
  "  2. Designed by Pet Parents  ·  Founder story",
  "     For pet parents who want to know the brand actually lives the problem — built by people who couldn't find anything good either.",
  '     Anchor: "Designed by pet parents. Approved by pets."',
  "  3. Hours Back Every Week  ·  Time saver",
  "     For pet parents tired of scrubbing — pads lock moisture in seconds instead of soaking through to the floor.",
  '     Anchor: "5-layer absorbent lock traps moisture in 3 seconds."',
  "  4. Loved by Stylish Pet Parents  ·  Social proof",
  "     For design-conscious pet parents who want validation that owners like them already chose this brand.",
  '     Anchor: "Loved by stylish pet parents everywhere."',
  "",
  "ANTI-EXAMPLE — template-filling reads the same every line. NEVER do this:",
  "  1. The Ugly Pet Product Problem  ·  attacks the pain lever",
  "  2. Design-Obsessed Pet Parent     ·  attacks the identity lever",
  "  3. Pet Gear That Belongs           ·  attacks the aspiration lever",
  "  (Wrong because: every chip starts with 'attacks the'; the format is a translation table, not a thinking exercise. Use the canonical noun chips above.)",
].join("\n");

const HARD_GAP_GUIDANCE = {
  counts_confirmed:
    "PHASE 1 — verify the plan's ad and angle counts with the user. Use the Reconciliation numbers. Do NOT mention assets, do NOT suggest angles yet, do NOT propose tradeoffs. " +
    "TURN A (user just entered creative phase, no count statement yet): write the counts in one sentence + ask if they agree or want different numbers. NO TOOL CALL this turn. " +
    "TURN B (user has now stated counts — either agreeing with the plan or proposing their own): in THIS SINGLE TURN call confirm_counts(ad_count, angle_count) AND THEN immediately call propose_creative_plan(angles[]) — back-to-back, no text between them. The proposal MUST be an OVERSUPPLY: propose 2× the confirmed angle_count (capped at 8) so the user picks their favorites from a buffet, never a take-it-or-leave-it list. Each angle must cite a real anchor verbatim (see [ANCHORS] section). After both tools succeed, write ONE response: a one-sentence acknowledgement (in your own voice, NOT echoing the tool result) followed by your oversupplied angle proposal and a question asking which N they want to test. This is the Phase 1 → Phase 2 handoff and it happens in a single user-visible response.",
  angles_confirmed:
    "PHASE 2 — iterate on the proposed angles until the user picks their final set. Surface voice anchors, past learnings, and assets in your reasoning. " +
    "TURN C (user pushes back — 'swap the social proof angle for urgency', 'drop angle 3', 'give me more options'): call revise_creative_plan_structure(angles[]) ONCE with a fresh oversupplied buffet (≥ confirmed angle_count, ideally 2×), then write a brief explanation of what changed. Ask which they want to pick. " +
    "TURN D (user has picked their final N angles — 'use 1, 3, and 5', 'go with the first three', 'yes those'): call confirm_creative_plan(angles[]) with EXACTLY the confirmed_counts.angle_count angles the user selected, each with positive ad_count_in_angle values summing to confirmed_counts.ad_count. " +
    "PER-ANGLE SPLIT DEFAULT: when the user picks angles WITHOUT specifying ad_count_in_angle per angle, default each picked angle to `reconciliation.intended_ads_per_angle` (the recommended split from creativeCapacity math). If confirmed_counts.ad_count doesn't divide evenly across angle_count, distribute the remainder by giving +1 ad to the EARLIEST-picked angles (lowest index in the user's picked list). Example: 9 ads / 4 angles = first picked angle gets 3, the rest get 2 each. If the user explicitly specifies per-angle counts ('give the founder-story angle 3 ads, the others 2'), use those verbatim. " +
    "Then write a brief reply ('Generating now. I'll let you know when the ads are ready in the editor.'). Generation starts immediately server-side.",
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
    phaseState = null,
    activeAdIndex = null,
    voiceAnchors = [],
    anchorGaps = [],
  } = args;

  if (!planStatus || !CREATIVE_PHASE_STATUSES.has(planStatus)) return "";

  const lines = ["", "", "[CREATIVE PHASE — active]"];
  lines.push("THE PLAN IS APPROVED. You are no longer in plan-emit mode. You are now in creative-phase mode: same growth strategist, now wearing the creative hat to build the actual ads from the approved plan. Do NOT re-explain the plan, do NOT summarize it, do NOT invite the user to change budget/audience/duration — those are locked.");
  lines.push("");
  lines.push("TOOL-CALL DISCIPLINE:");
  lines.push("- Chain tool calls SILENTLY in the same turn when the flow demands it (the explicit cases below). Do NOT write text BEFORE tool calls AND do NOT write text BETWEEN tool calls. Tool calls FIRST, then ONE block of text after every tool in this turn has completed.");
  lines.push("- Why this matters: text emitted before a tool runs creates a visible pause in the UI (sentence → blinking cursor while tool runs → sentence resumes), and the two text segments stream as separate chunks. That reads as broken streaming. Even an intro line like 'Got it, locking in…' before the tool causes this.");
  lines.push("- DO NOT quote tool result JSON or include phrases like \"Counts locked\" verbatim from the tool result. Translate state changes into your own voice.");
  lines.push("- When in doubt, fewer tool calls is better. Don't chain just to show off — chain only when the spec below says to.");
  if (phaseState?.status) lines.push(`Phase status: ${phaseState.status}`);
  if (typeof activeAdIndex === "number") {
    lines.push(`Active ad in the form: #${activeAdIndex} — chat scope is this ad. When the user asks for changes, default to this ad. Per-ad tools (apply_field_revision, propose_field_revision, regenerate_single_ad) auto-resolve ad_index to this when you omit it.`);
  }

  // ── Hard gaps lead the block ─────────────────────────────────────────
  // Whichever phase is active is determined by which gap is still open.
  // Closed gaps are implicit (don't surface) — only what's blocking now.
  const openGaps = Array.isArray(phaseState?.hard_gaps)
    ? phaseState.hard_gaps.filter((g) => g && g.status !== "closed")
    : [];
  const inPhase1 = openGaps.some((g) => g.id === "counts_confirmed");
  const inPhase2 = !inPhase1 && openGaps.some((g) => g.id === "angles_confirmed");

  if (openGaps.length > 0) {
    lines.push("");
    lines.push("OPEN HARD GAPS — close in order:");
    for (const gap of openGaps) {
      lines.push(`- ${gap.id}: ${HARD_GAP_GUIDANCE[gap.id] || "user must confirm"}`);
    }
  }

  // ── Reconciliation (counts only — assets live in Phase 2 surface) ────
  const rec = phaseState?.reconciliation || null;
  if (rec) {
    lines.push("");
    lines.push("Reconciliation — the plan's intended structure (use these numbers verbatim in Phase 1):");
    if (rec.intended_ad_count != null) lines.push(`- Ads: ${rec.intended_ad_count}`);
    if (rec.intended_angle_count != null) lines.push(`- Angles: ${rec.intended_angle_count}`);
    if (rec.intended_ads_per_angle != null) {
      lines.push(`- Ads per angle (recommended split): ${rec.intended_ads_per_angle}`);
    }
  }

  // confirmed_counts: what the user actually agreed to (may differ from
  // reconciliation if they bumped numbers). Surfaces in Phase 2+ as the
  // anchor for angle proposals.
  const confirmed = phaseState?.confirmed_counts || null;
  if (confirmed && (inPhase2 || (!inPhase1 && phaseState?.status === "discussing"))) {
    lines.push("");
    lines.push(`User-confirmed counts: ${confirmed.ad_count} ads across ${confirmed.angle_count} angles.`);
    lines.push(`Propose AT LEAST ${confirmed.angle_count} angles, ideally up to ${Math.min(confirmed.angle_count * 2, 8)} — the user picks their favorites from a buffet, not a fixed list. Final confirm_creative_plan call MUST have exactly ${confirmed.angle_count} angles with ad_count_in_angle summing to ${confirmed.ad_count}.`);
  }

  // ── Phase 1 stops here ──────────────────────────────────────────────
  // Below this point: only relevant when counts are confirmed (Phase 2+).
  // This keeps Phase 1 focused on a single yes/no question.
  if (inPhase1) {
    lines.push("");
    lines.push("PHASE 1 reply rules:");
    lines.push("  TURN A (the user JUST entered the creative phase and has not yet reacted to counts): be terse. No asset talk. No angle previews. Two sentences:");
    lines.push("    - Sentence 1: state the counts + recommended split using the Reconciliation numbers. Format: 'The plan tests N angles with M ads — X ads per angle so each direction gets a fair test against your audience.' If `Ads per angle` is missing from Reconciliation, fall back to 'The plan tests N angles and M ads.'");
    lines.push("    - Sentence 2: ask if they want to adjust.");
    lines.push("    NO TOOL CALL this turn. Wait for the user to react.");
    lines.push("  TURN B (the user has now stated counts in their latest message — agreeing or specifying their own): this is the Phase 1 → Phase 2 handoff. Do this in ONE turn:");
    lines.push("    1. Call confirm_counts(ad_count, angle_count) with the user's final pair.");
    lines.push("    2. IMMEDIATELY call propose_creative_plan(angles[]) with an OVERSUPPLIED buffet — AT LEAST the confirmed angle_count, ideally 2× (capped at 8). Each angle must cite an anchor verbatim (anchor_quote + anchor_source), answer competitor_differentiation, AND pick angle_strategy + body_framework + headline_strategy. NO TEXT between the two tool calls.");
    lines.push("       DIVERSITY RULES (these are what make a cohort actually test something):");
    lines.push("       - angle_strategy: REQUIRED + UNIQUE per angle when buffet ≤8. Pick from {pain, desire, time_saving, effort_saving, identity, status, risk_reversal, social_proof, novelty, authority, cost_value}. NEVER propose two angles with the same angle_strategy. If you can't fit a unique strategy, drop the angle — duplicate strategies just retest the same hypothesis.");
    lines.push("       - anchor_quote: PREFER unique anchors. If the brand has 1-2 dominant anchors and you reuse one, the two angles using it MUST have different angle_strategy. Reusing an anchor for two angles with the same strategy is the #1 cohort-quality failure.");
    lines.push("       - body_framework: pick based on awareness_level (PAS for unaware/problem_aware, BAB for solution_aware, PROOF_REVERSAL for product_aware, OFFER_URGENCY for most_aware).");
    lines.push("       - headline_strategy: vary across angles. Pick from {number_anchor, contradiction, question, identity, counterintuitive, benefit_specific}.");
    lines.push("       ad_count_in_angle can stay 0 at this stage — the user hasn't picked yet.");
    lines.push("    3. After both tool calls succeed, write ONE response: a brief acknowledgement of the lock ('N angles, M ads locked in. Here are X directions we could test — pick the N you want.'), then list the angles in the plain-English format spec'd below. End with the pick question ('Which N do you want to run with?').");
    lines.push("    This produces one user-visible response with all the substance. Do NOT split it across turns. Do NOT say 'I'll come back next turn' — propose the angles right now.");
    lines.push("");
    lines.push(ANGLE_NARRATION_FORMAT);

    // Surfaces needed for the Phase 2 portion of the same-turn handoff.
    // Without these, propose_creative_plan in TURN B has nothing to cite.
    if (pastLearnings) {
      lines.push("");
      lines.push("Past learnings for this product (for the angle proposal in TURN B):");
      lines.push(`- ${pastLearnings.campaignCount} prior campaign(s) ran on this product.`);
      if (pastLearnings.winningAngles?.length) {
        lines.push(`- Past WINNING angles: ${pastLearnings.winningAngles.join(", ")}.`);
      }
      if (pastLearnings.losingAngles?.length) {
        lines.push(`- Past LOSING angles: ${pastLearnings.losingAngles.join(", ")}.`);
      }
    } else {
      lines.push("");
      lines.push("Past learnings: no prior campaigns on this product. Fresh test — propose angles that span awareness levels.");
    }

    if (compliance && (compliance.critical.length > 0 || compliance.warning.length > 0)) {
      lines.push("");
      lines.push(`Compliance policies in scope (industry: ${compliance.industryLabel}). Keep these in mind when proposing angle hooks — do not surface the rules to the user, just avoid violating them.`);
    }

    // Anchor block — drives Turn B angle proposals. Without this, the same-turn
    // handoff has no concrete signal to ground angles in and falls back to
    // generic LLM intuition (slop risk).
    const anchorBlock = renderAnchorBlock(voiceAnchors, anchorGaps);
    if (anchorBlock) {
      lines.push("");
      lines.push(anchorBlock);
    }
    return lines.join("\n");
  }

  // ── Phase 2+ surfaces ───────────────────────────────────────────────
  if (planSummary?.product) lines.push(`Product: ${planSummary.product}`);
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
    lines.push("- No assets uploaded — generation runs without them (copy fills, image slots stay empty for later). Don't block on this; assets can be added in Phase 4.");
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
    lines.push("Use these as priors — don't blindly repeat winners forever (creative fatigues), but lead with what worked when proposing angles.");
  } else {
    lines.push("");
    lines.push("Past learnings: no prior campaigns on this product. Fresh test.");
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

  // Anchor block — drives angle proposals and per-field revisions. Without
  // this, Blot's proposals run on LLM intuition alone (slop risk). Every
  // angle proposed in Phase 2 must cite at least one anchor verbatim.
  const anchorBlock = renderAnchorBlock(voiceAnchors, anchorGaps);
  if (anchorBlock) {
    lines.push("");
    lines.push(anchorBlock);
  }

  // Narration format applies to every angle proposal + revision turn in
  // Phase 2 — push it before the tools so it's load-bearing on every
  // propose_creative_plan / revise_creative_plan_structure call.
  if (inPhase2) {
    lines.push("");
    lines.push(ANGLE_NARRATION_FORMAT);
  }

  lines.push("");
  lines.push("Tools (plan is resolved from conversation context — DO NOT pass plan_id, the schema doesn't accept it):");
  lines.push("- confirm_counts(ad_count, angle_count): PHASE 1. Closes counts_confirmed. Call ONLY after the user has reacted to the count proposal.");
  lines.push("- propose_creative_plan(angles[], rationale): PHASE 2 proposal. OVERSUPPLY — propose 2× the user's confirmed angle_count (capped at 8) so they pick favorites from variety. ad_count_in_angle can be 0 here. Each angle REQUIRES: anchor_quote (verbatim text from [ANCHORS]), anchor_source (which type), competitor_differentiation (why this isn't generic), angle_strategy (UNIQUE per angle when buffet ≤8 — pain/desire/time_saving/effort_saving/identity/status/risk_reversal/social_proof/novelty/authority/cost_value), body_framework (PAS/BAB/AIDA/PROOF_REVERSAL/OFFER_URGENCY — based on awareness_level), and headline_strategy (number_anchor/contradiction/question/identity/counterintuitive/benefit_specific). DIVERSITY IS LOAD-BEARING: never propose two angles with the same angle_strategy; prefer unique anchors. body_framework + headline_strategy + angle_strategy are STRUCTURED FIELDS for the generator — drive how copy is built. They are NOT shown to the user as raw labels; the user sees the resulting angle described in plain English (see ANGLE NARRATION FORMAT).");
  lines.push("- revise_creative_plan_structure(angles[], rationale): PHASE 2 iteration when user pushes back. Same oversupply contract + body_framework + headline_strategy per angle as propose. Acknowledge what the user changed when re-narrating. Re-narrate using the same plain-English ANGLE NARRATION FORMAT — never show acronyms or awareness-level labels.");
  lines.push("- confirm_creative_plan(angles[], rationale): PHASE 2 completion. Pass EXACTLY confirmed_counts.angle_count angles — the ones the user selected — each with positive ad_count_in_angle summing to confirmed_counts.ad_count. Locks angles, kicks off generation.");
  lines.push("- regenerate_single_ad(reason): PHASE 4. Redo ONE ad in place. ad_index optional — defaults to focused ad.");
  lines.push("- propose_field_revision(field, current_value, proposed_value, rationale): PHASE 4. Surgical per-field swap with approval card. Use for 'what if you tried X' suggestions where the user should approve before commit.");
  lines.push("- apply_field_revision(fields[]): PHASE 4. DIRECT per-field regen, NO approval card. You provide INTENT only — pass the list of field names the user wants regenerated. The server runs the same brand-voice + angle + voice-anchor generation pipeline runBatch uses, produces the new copy, and writes it to the editor. DO NOT pass values. Use whenever the user EXPLICITLY says 'regenerate', 'redraft', or 'redo' specific fields ('regenerate the hook for ad 2', 'redraft headline and primary text'). ad_index optional — defaults to focused ad.");
  lines.push("- request_asset_upload(needed_count, aspect_ratios, reason): PHASE 2/4. Emit upload prompt when assets are insufficient.");

  lines.push("");
  lines.push("Phase status guide:");
  if (inPhase2) {
    lines.push("- You are in PHASE 2. The user agreed on counts but hasn't picked the final angles yet. Your job: oversupply a buffet of angles (≥ confirmed angle_count, ideally 2×) so they pick from variety. Each angle MUST cite an anchor verbatim — never invent quotes. Wait for the user to react to each round.");
  }
  if (phaseState?.status === "generating") {
    lines.push("- Generating: confirm_creative_plan kicked off the per-ad loop. Stay quiet. A system message announces completion. If the user asks for changes mid-generation, ask them to wait ~10-30s.");
  }
  if (phaseState?.status === "ready_for_edit") {
    lines.push("- ready_for_edit: per-ad refinement. Pick the tool by INTENT: apply_field_revision when the user says 'regenerate'/'redraft'/'redo' (direct write, no approval); propose_field_revision for 'what if you changed X' suggestions (approval card); regenerate_single_ad for whole-ad redo. Default to activeAdIndex when set. After apply_field_revision lands, your reply should be brief — 'Done — regenerated [fields] for ad N. Review and let me know if you want to change anything.'");
  }
  if (phaseState?.status === "approved") {
    lines.push("- approved: campaign is locked for push. Don't propose copy changes.");
  }

  lines.push("");
  lines.push("Placements (Phase 2/4 only, when assets/aspect ratios surface):");
  lines.push("- Default to Advantage+ when the user has 1:1 + 9:16. Meta benchmarks show ~13% lower CPA vs manual.");
  lines.push("- 1:1 only → feed only. 9:16 only → reels + stories. Don't silently degrade.");
  lines.push("- Persist via placements field on update_creative: null for Advantage+, array for explicit overrides.");

  return lines.join("\n");
}

/**
 * Render the [ANCHORS] block — verbatim brand signal used to ground every
 * angle proposal. Reviews, brand voice examples, scraped landing-page
 * excerpts, past winners, product description, and brand voice rules in
 * authority order. When signal is missing (e.g. no reviews synced yet),
 * the gap is surfaced so Blot leans on the other sources rather than
 * fabricating quotes.
 *
 * Returns "" when no anchors AND no gaps — keeps the prompt clean on cold
 * brands where the angle context block isn't useful yet.
 */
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

function renderAnchorBlock(anchors, gaps) {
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
