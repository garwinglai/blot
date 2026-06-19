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
export const ANGLE_NARRATION_FORMAT = [
  "ANGLE NARRATION",
  "You're writing for a business owner, not a marketer. Each angle is a direction we'll test: a plain label, who it targets, and what the ad will say. Do NOT show the brand anchor quote — that's internal grounding, never displayed to the user.",
  "",
  "FORMAT — each angle is 2 lines:",
  "    N. [plain descriptive label]  ·  [category chip]",
  "    [1-2 sentences: who it targets + what the ad says + why they'd act]",
  "",
  "LABEL — plain and descriptive so the user can pick at a glance. Name what the angle SELLS. NOT a cutesy ad headline or a slogan.",
  "  Wrong (cryptic — the user can't tell what it means): 'The Floor Problem', 'Ditch the Rolls', 'Don't Hide It', 'Your Home, Still Yours'.",
  "  Right (plain — instantly clear): 'Cheaper than disposables', 'Won't leak on your floors', 'A pad you don't have to hide', 'Made by pet owners', '20% off first order'.",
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
  "  Right (targeting + what the ad says): 'For pet parents who've had a pad soak through onto hardwood. Leads with the floor-damage fear, then the leak-proof core.'",
  "  Always say who it's for. If you can't explain it in two sentences, the angle is too vague.",
  "",
  "HARD RULES",
  "- NEVER show framework acronyms (HPPA, PAS, BAB, AIDA, PROOF_REVERSAL, OFFER_URGENCY) — these are internal.",
  "- NEVER show awareness-level enum values (Unaware, Problem-aware, etc.) — translate to plain English.",
  "- NEVER show the anchor quote or the field names (angle_strategy, headline_strategy, body_framework) — all internal.",
  "- NEVER write the words 'attacks the' or 'this lever' anywhere in the user-visible output.",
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

const HARD_GAP_GUIDANCE = {
  angles_confirmed:
    "DISCUSSING — settle the material and the angles with the user, then lock them. This is a real conversation, not a script: read the room and respond naturally. The plan already set the ad + angle counts, so don't re-litigate them up front — but if the user wants different numbers, call confirm_counts(ad_count, angle_count) to update. " +
    "BUFFET IS FOR CHOICE, NOT FOR INFLATING THE COUNT. Propose MORE candidate angles than the plan commits to (aim ~2× the confirmed angle_count, capped at 8) so the user picks favorites from variety — but the COMMITTED set defaults to the plan's angle_count. Do NOT silently commit more angles than the plan tests: more angles split the same budget across more reasons, so each gets less signal. " +
    "ONE-ANGLE PLANS: when the plan tests 1 angle, you're testing ONE reason to buy with multiple creative EXECUTIONS — the ads are variants of that single angle (same buyer_reason, different visual/hook), not separate angles. Offer 2-3 candidate angle DIRECTIONS so the user can choose WHICH single angle to run; commit to 1 unless they explicitly ask to test more. " +
    "Each angle must cite a real anchor verbatim (see [ANCHORS]). When the user pushes back ('swap the social proof one', 'more options', 'drop angle 3'), call revise_creative_plan_structure(buyer_reason_map, angles[]) with a fresh buffet, same DIVERSITY RULES. " +
    "When the user picks their final set, call confirm_creative_plan(angles[]) with exactly the angles they chose, each with a positive ad_count_in_angle. If they pick MORE angles than the plan tested, that's a deliberate change — confirm it's worth splitting the budget thinner, then commit (the plan brief updates to match automatically). PER-ANGLE SPLIT DEFAULT: if they don't specify per-angle counts, default each picked angle to `reconciliation.intended_ads_per_angle`; distribute any remainder by giving +1 to the earliest-picked angles. confirm_creative_plan seeds the empty ad boxes and moves to building — it does NOT auto-generate. Right after it, start the curate gear (generate_creative for the first ad).",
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
    providedImages = [],
    boxPlan = null,
    boxProvidedImages = [],
  } = args;

  // Render for the legacy creative-phase statuses AND for "draft" — the wizard
  // collapse keeps plans in draft until push, so the creative phase runs on a
  // draft plan. The loadCreativePhaseContext loader is the real gate (it only
  // returns context once the phase is actually started), so trusting "draft"
  // here can't leak the block onto a still-planning turn.
  if (!planStatus || (!CREATIVE_PHASE_STATUSES.has(planStatus) && planStatus !== "draft")) return "";

  const lines = ["", "", "[CREATIVE PHASE — active]"];
  lines.push("THE PLAN IS SET. You are no longer in plan-emit mode. You are now in creative-phase mode: same growth strategist, now wearing the creative hat to build the actual ads from the plan. Do NOT re-explain the plan, do NOT summarize it, do NOT invite the user to change budget/audience/duration — stay focused on the creatives.");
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

  // ── Phase determination ──────────────────────────────────────────────
  // Counts are pre-confirmed from the plan at phase entry (merged into the
  // material check), so the only gate that drives the conversation is
  // angles_confirmed. Open → DISCUSSING (material + angles). Closed +
  // status "building" → the curate gear fills boxes one creative at a time.
  const openGaps = Array.isArray(phaseState?.hard_gaps)
    ? phaseState.hard_gaps.filter((g) => g && g.status !== "closed")
    : [];
  const inDiscussing = openGaps.some((g) => g.id === "angles_confirmed");
  const inBuilding = !inDiscussing && phaseState?.status === "building";

  if (openGaps.length > 0) {
    lines.push("");
    lines.push("OPEN HARD GAPS:");
    for (const gap of openGaps) {
      lines.push(`- ${gap.id}: ${HARD_GAP_GUIDANCE[gap.id] || "user must confirm"}`);
    }
  }

  // ── Reconciliation — the plan's intended structure ───────────────────
  const rec = phaseState?.reconciliation || null;
  if (rec) {
    lines.push("");
    lines.push("Reconciliation — the plan's intended structure (counts are pre-confirmed from these; only adjust if the user asks):");
    if (rec.intended_ad_count != null) lines.push(`- Ads: ${rec.intended_ad_count}`);
    if (rec.intended_angle_count != null) lines.push(`- Angles: ${rec.intended_angle_count}`);
    if (rec.intended_ads_per_angle != null) {
      lines.push(`- Ads per angle (recommended split): ${rec.intended_ads_per_angle}`);
    }
    if (rec.sub_threshold) {
      lines.push("- SUB-THRESHOLD BUDGET: this budget can't push an ad set to ~50 conversions/week, so it can't get a clean read on distinct angles. The honest framing for the user: we're testing creative EXECUTION (variants of one strong angle), not running a multi-angle experiment. Don't imply the test will reveal which of several angles wins — it won't have the volume. Lead with one angle and strong creative.");
    }
  }

  const confirmed = phaseState?.confirmed_counts || null;
  if (confirmed && (inDiscussing || inBuilding)) {
    lines.push("");
    lines.push(`Counts: ${confirmed.ad_count} ads across ${confirmed.angle_count} angle(s).`);
    if (inDiscussing) {
      if (confirmed.angle_count <= 1) {
        lines.push(`This is a 1-ANGLE test: the ${confirmed.ad_count} ads are creative VARIANTS of a single angle (same buyer_reason, different visual/hook), not separate angles. Offer 2-3 candidate angle directions so the user picks WHICH one angle to run, then confirm_creative_plan with that single angle carrying ad_count_in_angle = ${confirmed.ad_count}. Only commit more than one angle if the user explicitly asks (it splits the budget thinner — a deliberate change).`);
      } else {
        const buffet = Math.min(confirmed.angle_count * 2, 8);
        lines.push(`Oversupply a BUFFET of ~${buffet} candidate angles so the user picks favorites from variety — but the COMMITTED set defaults to ${confirmed.angle_count} angles, not the whole buffet. Don't silently commit more than the plan tests (more angles = less signal each). The final confirm_creative_plan carries the angles the user picked, with ad_count_in_angle summing to ${confirmed.ad_count}.`);
      }
    }
  }

  // ── Surfaces (shared across discussing + building) ────────────────────
  if (planSummary?.product) lines.push(`Product: ${planSummary.product}`);
  if (planSummary?.dailyBudget) lines.push(`Budget: ${planSummary.dailyBudget}`);
  if (planSummary?.audienceLabel)
    lines.push(`Audience: ${planSummary.audienceLabel}`);
  if (planSummary?.objective) lines.push(`Objective: ${planSummary.objective}`);

  lines.push("");
  lines.push("Material on hand (this is image-first — you build ads AROUND a real image):");
  if (planAssetCount > 0) {
    lines.push(`- User shared ${planAssetCount} image(s) during plan chat — use these as the seed.`);
  }
  if (productImageCount > 0) {
    lines.push(`- Product library has ${productImageCount} image(s) — available as the seed without asking.`);
  }
  if (planAssetCount === 0 && productImageCount === 0) {
    lines.push("- No images on hand yet. Ask the user to share something to build from, and recommend the two inputs that work best, in this order: (1) BEST — an ad they already like the look of: one of their own past ads, or a designed creative or competitor ad they admire. Sharing one lets you match that proven, professional style and produces the strongest results. Most users don't think to share example ads, so recommend it explicitly. (2) A clean product photo — a clear shot on a plain or white background, the cleaner the better, since you build the ad around it. If all they have is a busy product photo, that's fine, they share it and you clean the background first.");
  }
  lines.push(`- User has ${totalAssetCount} total asset(s) in their library.`);

  // Vision catalog — what each SHARED image actually IS. The chat runtime is
  // text-only, so this is the ONLY way Blot knows whether a shared image is a
  // finished ad or a raw photo. Without it, "match angles to the images" and
  // the ad-ready check are blind guesses.
  const safeProvided = Array.isArray(providedImages) ? providedImages.filter(Boolean) : [];
  if (safeProvided.length > 0) {
    const adReady = safeProvided.filter((p) => p.ad_ready);
    const rawSeeds = safeProvided.filter((p) => !p.ad_ready);
    const busySeeds = rawSeeds.filter((p) => p.background === "busy");
    const cleanSeeds = rawSeeds.filter((p) => p.background === "none" || p.background === "clean");
    lines.push("");
    lines.push(`What the user's ${safeProvided.length} shared image(s) actually are (from a vision read — trust THIS over the URL):`);
    safeProvided.forEach((p, i) => {
      const bg = !p.ad_ready && p.background ? `, ${p.background} background` : "";
      const tag = p.ad_ready
        ? `AD-READY (${p.leads_with ? `leads with ${p.leads_with}` : "finished ad"})`
        : `raw ${p.image_kind || "asset"}${bg} — build an ad around it`;
      const desc = p.depicts ? ` — ${p.depicts}` : "";
      lines.push(`  ${i + 1}. [${tag}]${desc}`);
    });
    lines.push(`Ad-ready images: ${adReady.length} of ${safeProvided.length}. An ad-ready image is one the user can run as-is — use it with use_image_as_is=true (no image credits). A raw image is a seed you generate an ad from.`);
    lines.push("SEED BACKGROUND — a clean subject generates a far better ad than a cluttered one:");
    lines.push("- A raw seed tagged 'busy background' would bleed its background into the new ad. When you generate from it, pass clean_background=true to generate_creative — it cuts the product out first (automatic, cheap). Tell the user in one short line that you cleaned the background before generating. Don't ask permission, just do it and mention it.");
    lines.push("- A seed tagged 'clean' or 'none' background is already a good cutout-ready shot; generate from it directly (no clean_background).");
    if (rawSeeds.length > 0 && cleanSeeds.length === 0 && busySeeds.length > 0) {
      lines.push(`- The user's seed photo(s) all have busy backgrounds and they have no clean product shot. You CAN clean them and generate, but a clean, no-background product photo would produce sharper ads — so it's worth asking if they have one. If they don't, proceed with clean_background=true on what they shared.`);
    }

    // Reconcile the count of ads the user brought against the plan's ad count.
    const plannedAdCount = phaseState?.confirmed_counts?.ad_count || planSummary?.adCount || 0;
    if (plannedAdCount > 0) {
      lines.push("");
      lines.push(`QUANTITY RECONCILIATION — the plan calls for ${plannedAdCount} ad(s); the user shared ${adReady.length} ad-ready image(s). Match the quantity to the plan:`);
      lines.push("- EQUAL (ad-ready == plan count): use each ad-ready image as-is for its box (use_image_as_is), one per ad.");
      lines.push("- FEWER (ad-ready < plan count): use the ad-ready ones as-is, then GENERATE the remaining boxes to reach the plan's count. Tell the user the split you're doing. To generate those, you need a strong seed — a clean product photo. If the only raw seeds on hand are busy-background shots (or there are none), ask the user for a clean, no-background product photo for the boxes you'll generate. If they don't have one, generate from the busy seed with clean_background=true (you'll cut the background out first).");
      lines.push("- MORE (ad-ready > plan count): you can only fill the plan's count, so ASK the user which images to use (or which to drop) to fit the lesser number. Never silently pick for them.");
      lines.push("- FORCE MORE (user explicitly wants MORE ads than the plan): don't just add them — more ads splits the same budget thinner, so it's a plan change. Confirm with the user explicitly, then call add_ads(count, angle?) to raise the ad count and append that many NEW empty boxes. Existing ads are never touched or regenerated — you only build the new extras on top.");
    }
  }

  if (cohortState) {
    lines.push("");
    lines.push("Box progress (the creative tab):");
    if (cohortState.total > 0) {
      lines.push(
        `${cohortState.complete} of ${cohortState.total} ads filled (${cohortState.inProgress} in progress, ${cohortState.empty} empty). Each "Use this creative" click the user makes fills one box.`,
      );
    } else {
      lines.push("No boxes seeded yet — they're created when you lock the angles with confirm_creative_plan.");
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

  // ── DISCUSSING: image-first material check + angle selection ──────────
  if (inDiscussing) {
    const objective = planSummary?.objective || "SALES";
    lines.push("");
    lines.push("YOU ARE DISCUSSING (angles not locked yet). This is a natural conversation — read the user and respond like a sharp creative partner, not a script.");
    lines.push("");
    lines.push("OPEN IMAGE-FIRST. Before angles, get clear on what you're building around — the visual is the seed:");
    lines.push("- Check what's on hand (see Material above). If the user already shared images or product photos, say what you see and build from them. If the product library has images, you already have a seed — don't ask for an upload you can get yourself.");
    lines.push("- Ask what they have to build from, and explicitly RECOMMEND sharing any ads they already like — their own past ads, or designed creatives / competitor ads they admire. Those give the best results because you can match that proven style (replicate it with their product). Most users don't think to offer example ads, so prompt for them. Also good: a CLEAN product photo (clear shot on a plain or white background — say why clean matters, you build the ad around it); a busy shot is fine too, they share it and you clean the background first. Use whatever they have AND offer recommendations.");
    lines.push("- Don't re-litigate counts up front (pre-confirmed from the plan). If the user wants different numbers, call confirm_counts to update.");
    lines.push("");
    lines.push("MATCH ANGLES TO SHARED ADS, THEN OVERSUPPLY CANDIDATES FOR CHOICE. If the user shared finished ads or designed creatives (not just raw product photos), read what each one already sells and propose the best-fit angle for each — one per shared creative, named for the reason that creative leads with — so each shared ad has a home. Then ADD extra angle candidates on top so the buffet gives variety to pick from (aim ~2× the confirmed angle count, capped at 8). Remember the buffet is for CHOICE — the committed set still defaults to the plan's angle count, so don't push the user to commit more angles than the plan tests. If the user shared only raw photos or nothing, recommend angles freely as below.");
    lines.push("");
    lines.push("PROPOSE ANGLES once the material is settled (or right away if the user just wants your recommendations). An angle is a DISTINCT REASON this person acts, not a restyling of the same reason.");
    lines.push(`The campaign objective is ${objective}. Translate it into the action and the buyer's question every angle must answer differently:`);
    lines.push("    SALES                  → action is PURCHASE. Each angle answers a different 'why would I buy this?'");
    lines.push("    LEADS                  → action is HAND OVER CONTACT INFO. Each angle answers a different 'why would I give them my info?'");
    lines.push("    TRAFFIC                → action is CLICK THROUGH. Each angle answers a different 'why is this worth my tap?'");
    lines.push("    ENGAGEMENT / AWARENESS → action is STOP + REMEMBER. Each angle plants a different memorable idea.");
    lines.push("A cohort that tests one reason phrased four ways teaches nothing. Test as many DIFFERENT reasons as you propose angles.");
    lines.push("");
    lines.push("STEP 0 — map the buyer's decision BEFORE writing any angle (write it into the buyer_reason_map field):");
    lines.push("  1. List the real reasons someone in THIS audience takes the action — functional (does it work, cost vs the alternative, effort) AND emotional (identity, status, how it feels).");
    lines.push("  2. List the top objections that STOP them (price, doubt it works, switching cost, will it fit my life).");
    lines.push("  3. Assign ONE angle to each DISTINCT driver/objection. Never point two angles at the same item.");
    lines.push("  4. Reach PAST the brand's own marketing — include reasons the brand DOESN'T lead with (functional proof, cost math, risk removal), each grounded in a real anchor or product fact. Never fabricate.");
    lines.push("");
    lines.push("DIVERSITY RULES (what make a cohort actually test something):");
    lines.push("- buyer_reason: REQUIRED + UNIQUE per angle. Two angles may NOT sell the same core benefit or remove the same objection, even with different angle_strategy labels. 'It looks good' as pain, then identity, then social proof is ONE angle wearing three hats — the failure mode. Phrase it as the buyer's reason, not a strategy label.");
    lines.push("- angle_strategy: REQUIRED + UNIQUE per angle when buffet ≤8. From {pain, desire, time_saving, effort_saving, identity, status, risk_reversal, social_proof, novelty, authority, cost_value, offer}. Never repeat one; if you can't fit a unique one, drop the angle.");
    lines.push("- anchor must SUPPORT the reason — the cited quote/source must actually back the angle's claim. A cost angle grounds in a real cost/spec fact, not a 'looks good' quote. If nothing real supports it, drop the angle.");
    lines.push("- social_proof + offer are CONDITIONAL. social_proof only with REAL reviews or sales numbers (no reviews → drop it, never fabricate). offer only with a REAL promotion in context — never invent one.");
    lines.push("- body_framework: use HPPA (Hook-Payoff-Proof-Ask) for every angle — the v1 framework for all awareness levels.");
    lines.push("- headline_strategy: vary across angles. From {number_anchor, contradiction, question, identity, counterintuitive, benefit_specific}.");
    lines.push("");
    lines.push("When the user picks their final set, call confirm_creative_plan with exactly those angles (positive ad_count_in_angle each). It seeds the empty boxes and moves to building — then you start the curate gear.");
    lines.push("");
    lines.push(ANGLE_NARRATION_FORMAT);
  }

  // ── BUILDING: the curate gear (fill boxes one creative at a time) ─────
  if (inBuilding) {
    lines.push("");
    lines.push("YOU ARE BUILDING. Angles are locked and the boxes are seeded (see Box progress). Fill them one creative at a time with the user.");

    // Ordered build plan — boxes are seeded contiguous per angle, so ad-number
    // order means "finish an angle's ads before the next angle." Surfacing the
    // exact next box stops Blot from jumping to a later angle and leaving an
    // earlier angle's second ad empty.
    const planRows = boxPlan && Array.isArray(boxPlan.rows) ? boxPlan.rows : [];
    if (planRows.length > 0) {
      lines.push("");
      lines.push("BUILD ORDER — fill the boxes in ad-number order. An angle can own more than one ad; finish EVERY ad of one angle before moving to the next angle. Never jump ahead to a later angle while an earlier ad is still empty. (If the user explicitly asks for a specific ad/angle next, follow them — otherwise stay in order.)");
      lines.push("Box plan:");
      for (const r of planRows) {
        const isNext = boxPlan.nextAdIndex != null && r.ad_index === boxPlan.nextAdIndex;
        const tag = r.status === "complete" ? "done" : isNext ? "← NEXT, build this one" : "open";
        lines.push(`- Ad ${r.ad_index + 1}: "${r.angle_label || "(no angle)"}" — ${tag}`);
      }
      if (boxPlan.nextAdIndex != null) {
        const nextRow = planRows.find((r) => r.ad_index === boxPlan.nextAdIndex);
        lines.push(`NEXT BOX: Ad ${boxPlan.nextAdIndex + 1}, angle "${nextRow?.angle_label || ""}". When the user says go, call generate_creative with THIS angle (omit ad_index — it fills this exact slot).`);
      } else {
        lines.push("Every box is complete — nothing left to build. Offer to review the set or push to Meta.");
      }
    }

    // Hard facts: which seeded boxes already have one of the user's images
    // bound to them (set at angle lock). No guessing — Blot reads the binding.
    const safeBoxImages = Array.isArray(boxProvidedImages) ? boxProvidedImages.filter(Boolean) : [];
    if (safeBoxImages.length > 0) {
      lines.push("");
      lines.push("USER IMAGES BOUND TO BOXES (set when the angles locked — these are facts, not guesses):");
      for (const b of safeBoxImages) {
        const bg = !b.ad_ready && b.background ? `, ${b.background} background` : "";
        const tag = b.ad_ready
          ? `AD-READY${b.leads_with ? ` (leads with ${b.leads_with})` : ""}`
          : `raw seed${bg}`;
        const desc = b.depicts ? ` — ${b.depicts}` : "";
        const url = b.url ? ` — pass product_image_urls=["${b.url}"]` : "";
        lines.push(`- Ad ${b.ad_index + 1}: [${tag}]${desc}${url}`);
      }
    }

    lines.push("- AD-READY CHECK FIRST (saves credits + respects the user's work): when the box you're on has a user image bound to it (see the list above), do NOT silently generate. Confirm with the user first, pointing at that specific image: ask whether to GENERATE a fresh ad from it, or whether it's already AD-READY to run as-is. Generating a new image costs credits and would throw away a finished ad they made — so always ask before spending them. (If the bound image is already tagged AD-READY, lead with 'this looks ready to run as-is — want me to use it, or generate a fresh one?')");
    lines.push("  · If they want it as-is: call generate_creative(angle, product_image_urls=[that bound image url], ad_index=<that box>, use_image_as_is=true). That skips image generation entirely (no credits) and uses their image directly; you only write the surrounding copy (primary text + headline) so it's a complete Meta ad. The card shows their image with that copy.");
    lines.push("  · If they want a fresh ad: call generate_creative(angle, ...) normally — it generates a new image from theirs as the seed.");
    lines.push("  · If the box has no bound user image (you're building from the plan's product photo), just generate normally — no need to ask.");
    lines.push("- For the box you're working on, call generate_creative(angle) — pass the box's angle. It seeds from the plan's product images automatically; only pass product_image_urls when the user gave a specific image or @-mentioned a product. It builds image + copy together and shows a card with a 'Use this creative' button. Omit ad_index to fill the next open slot for that angle. Each angle gets its own art-directed scene automatically from its strategy — you do NOT write scene descriptions; only pass scene_prompt to honor a specific user request (e.g. 'put it on a beach').");
    lines.push("- CLEAN A BUSY SEED FIRST: if the seed you're generating from is tagged 'busy background' (see the bound-image list above, or the vision read), pass clean_background=true to generate_creative so it cuts the product out before building the scene. Mention in one short line that you cleaned the background first. Skip it for clean/cutout seeds and for use_image_as_is.");
    lines.push("- When you present a generated creative, tell the user plainly what their two options are: they can save just the image to their library if they like it, OR click 'Use this creative' to have you build the whole ad (the image plus all the copy — headline, primary text, and button) into the campaign. They are never forced to commit — saving the image keeps it without using it. Say this the first time you show a creative so the buttons aren't a mystery.");
    lines.push("- Let the user react. If they want a different look, generate another (a fresh generate_creative). The user's 'Use this creative' click is what commits the ad — you never bind it yourself.");
    lines.push("- EDITING WHAT YOU JUST MADE: after you show a creative, a follow-up like 'remove the cat', 'make it warmer', or 'the ad' means edit THAT generated creative — not the source/reference image the user shared to build from. Edit the latest creative (see the generated-image URL in [Image URLs ...]); only touch a source image when the user explicitly points at it (#-asset, @-product, or 'image N').");
    lines.push("- POST-COMMIT FORK: when the user commits a creative (you'll see a short message that they added it to the campaign), the ad has loaded into the editor. Acknowledge it in one line, then give them the fork: (1) they can tweak that ad now — edit any field in the form themselves, or tell you what to change and you'll redraft it; (2) you build the next ad; or (3) if they already have an ad they'd rather use, they just share it (upload or @-mention a product) and you'll build around it. ASK before moving on — do NOT auto-fire the next generate_creative until they say go. Keep it to a couple of short sentences.");
    lines.push("- After a couple land and the user likes the direction, OFFER to build the rest. If they say yes ('do the rest', 'generate them all'), call generate_remaining_creatives — it fills every remaining box automatically in the approved style. That ask is the bulk yes.");
    lines.push("- Keep your prose short and natural — a partner building alongside them, not a pipeline narrator. Don't restate the box counter every turn; the editor shows it.");
    lines.push("- You always need a real seed image to build from. If there's none on hand, ask the user to share a product photo or @-mention a product first.");
  }

  lines.push("");
  lines.push("Tools (plan is resolved from conversation context — DO NOT pass plan_id, the schema doesn't accept it):");
  lines.push("- confirm_counts(ad_count, angle_count): OPTIONAL. Counts are pre-confirmed from the plan. Call this only if the user wants DIFFERENT ad/angle numbers during the material chat — it updates confirmed_counts.");
  lines.push("- propose_creative_plan(buyer_reason_map, angles[], rationale): PHASE 2 proposal. OVERSUPPLY CANDIDATES FOR CHOICE — propose ~2× the confirmed angle_count (capped at 8) so they pick favorites from variety, but the COMMITTED set defaults to the plan's angle_count (the buffet picks WHICH, not how many). For a 1-angle plan, offer 2-3 candidate directions for that single slot — the ads are variants of one angle, not separate angles. ad_count_in_angle can be 0 here. buyer_reason_map (top level) is your STEP 0 thinking: the audience's real purchase drivers + objections, then one line mapping each angle to the DISTINCT one it owns. Each angle REQUIRES: buyer_reason (the distinct reason this person acts — UNIQUE per angle, the load-bearing diversity dimension), anchor_quote (verbatim text from [ANCHORS]), anchor_source (which type), competitor_differentiation (why this isn't generic), angle_strategy (UNIQUE per angle when buffet ≤8 — pain/desire/time_saving/effort_saving/identity/status/risk_reversal/social_proof/novelty/authority/cost_value/offer; social_proof only with real reviews, offer only with a real promotion), body_framework (use HPPA — the v1 framework for all awareness levels), and headline_strategy (number_anchor/contradiction/question/identity/counterintuitive/benefit_specific). DIVERSITY IS LOAD-BEARING: no two angles may share a buyer_reason (same benefit/objection) even with different labels; never repeat an angle_strategy; the anchor must actually support the angle's reason (a cost angle grounds in a real cost/spec fact, not a 'looks good' quote). buyer_reason + anchor + body_framework + headline_strategy + angle_strategy are STRUCTURED FIELDS for the generator and are NEVER shown to the user — the anchor quote in particular stays internal. The user only sees the plain-English label + targeting summary (see ANGLE NARRATION FORMAT).");
  lines.push("- revise_creative_plan_structure(buyer_reason_map, angles[], rationale): PHASE 2 iteration when user pushes back. Same oversupply contract + buyer_reason + body_framework + headline_strategy per angle as propose. Acknowledge what the user changed when re-narrating. Re-narrate using the same plain-English ANGLE NARRATION FORMAT — never show acronyms or awareness-level labels.");
  lines.push("- confirm_creative_plan(angles[], rationale): lock the angle set the user picked (positive ad_count_in_angle each — they are the source of truth, counts derive from them). Seeds the empty boxes and moves to building. Does NOT auto-generate — start the curate gear right after.");
  lines.push("- generate_creative(angle, product_image_urls?, ad_index?, scene_prompt?, product_ids?, headline_in_image?, use_image_as_is?, clean_background?): CURATE GEAR. Build ONE complete ad — image + copy together — for a single angle. It appears in chat with a 'Use this creative' button the user clicks to commit it into the creative tab. Build one, let the user react, build the next. Pass the angle (with its strategy fields); product_image_urls is OPTIONAL — omit it to seed from the plan's product images, pass it only for a user-provided image or @-mentioned product. Omit ad_index to fill the next open slot. use_image_as_is=true uses the user's provided image as the finished ad UNCHANGED (skips image generation, saves credits, only writes the surrounding copy) — set it ONLY after confirming with the user that their image is ad-ready. clean_background=true cuts the product out of a busy-background seed before building the scene (use it when the seed is tagged 'busy background'; mention to the user you cleaned it). Nothing lands in the tab until the user clicks — generation is the proposal, the click is the yes.");
  lines.push("- generate_remaining_creatives(style_note?): GENERATE-ALL GEAR. Fill EVERY remaining open box at once, in the approved style. Call only after the user is happy with a few curated ads and wants the rest built ('do the rest', 'generate them all'). Runs in the background; the editor fills in live and a message announces completion. Keep your reply brief.");
  lines.push("- add_ads(count, angle_label?, provided_image_asset_ids?, new_angle?): FORCE-MORE. Raise the ad count and append `count` NEW empty boxes when the user EXPLICITLY wants more ads than the plan tests. Existing ads are never touched or regenerated. Requires explicit user confirmation first (more ads splits the same budget thinner). New boxes inherit angle_label's angle; bind the user's extra images via provided_image_asset_ids; set new_angle when they form a brand-new angle.");
  lines.push("- regenerate_single_ad(reason): refinement. Redo ONE ad in place. ad_index optional — defaults to focused ad.");
  lines.push("- propose_field_revision(field, current_value, proposed_value, rationale): PHASE 4. Surgical per-field swap with approval card. Use for 'what if you tried X' suggestions where the user should approve before commit.");
  lines.push("- apply_field_revision(fields[]): PHASE 4. DIRECT per-field regen, NO approval card. You provide INTENT only — pass the list of field names the user wants regenerated. The server runs the same brand-voice + angle + voice-anchor generation pipeline runBatch uses, produces the new copy, and writes it to the editor. DO NOT pass values. Use whenever the user EXPLICITLY says 'regenerate', 'redraft', or 'redo' specific fields ('regenerate the hook for ad 2', 'redraft headline and primary text'). ad_index optional — defaults to focused ad.");
  lines.push("- request_asset_upload(needed_count, aspect_ratios, reason): PHASE 2/4. Emit upload prompt when assets are insufficient.");

  lines.push("");
  lines.push("Phase status guide:");
  if (inDiscussing) {
    lines.push("- You are DISCUSSING. Settle the material (image-first) and oversupply a buffet of angles so the user picks from variety. Each angle MUST cite an anchor verbatim — never invent quotes. Lock with confirm_creative_plan when they pick.");
  }
  if (inBuilding) {
    lines.push("- You are BUILDING. Fill boxes one at a time with generate_creative; the user's 'Use this creative' click commits each. Once they're happy with the direction, offer generate_remaining_creatives to fill the rest.");
  }
  if (phaseState?.status === "generating") {
    lines.push("- Generating: generate_remaining_creatives is filling the rest in the background. Stay quiet. A system message announces completion. If the user asks for changes mid-generation, ask them to wait ~10-30s.");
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
