/**
 * Per-ad prompt builder for the creative-phase generator.
 *
 * ## Slot-architecture v1 (2026-05-26)
 *
 * The prompt is now SLOT-DRIVEN. Instead of asking the model for "a body
 * about angle X" (which produces generic ad-speak because the LLM defaults
 * to its training-data slop distribution), the prompt:
 *
 *   1. States the framework (HPPA for v1 — picked from angle.awareness_level
 *      via frameworks.frameworkForAwareness).
 *   2. Asks for chain-of-thought FIRST (strategy_reasoning).
 *   3. Asks for the body as a slot breakdown with one entry per slot.
 *   4. Each slot's purpose is injected verbatim from the framework
 *      ("1. HOOK: Stop the scroll in under 2 seconds...").
 *   5. Anti-slop exclusion list is explicit, not implied.
 *   6. Tone default = "smart founder texting a friend" — strips the LLM's
 *      default agency-creative voice.
 *   7. Length is char-based with hard caps at Meta's API limit + soft
 *      targets at Meta's display threshold. No word counts.
 *
 * Meta-native field mapping:
 *   - primary_text       → Meta `bodies[0]`  (long body, slot-built)
 *   - headline           → Meta `titles[0]`
 *   - description        → Meta `descriptions[0]` (optional)
 *   - cta                → Meta `call_to_action_types[0]`
 */

import { formatBrandContext } from "@/lib/brand/formatBrandContext";
import { languageDirective } from "./languageDirective";
import {
  frameworkForAngle,
  headlineStrategyGuidance,
  angleStrategyGuidance,
  HOOK_MOVES,
} from "./frameworks.js";
import { creativeObjectivePosture } from "./creativeObjectivePosture.js";
import { META_LIMITS } from "./metaLimits.js";
import { BODY_EXAMPLES_BY_FRAMEWORK, pickContrastingExample } from "./fewShotExamples.js";

export const GLOBAL_SLOP_BLOCKLIST = [
  "unlock", "transform", "elevate", "discover", "journey",
  "game-changer", "next-level", "revolutionize", "empower",
  "—",  // em dash
  ";",  // semicolon
];

// Phrases that LLMs default to because they sound deep but say nothing.
// Listing them explicitly as an exclusion costs ~50 tokens and kills 30%
// of slop output by itself.
export const ANTI_SLOP_PHRASES = [
  "Transform your X",
  "Discover the secret to Y",
  "Unlock your potential",
  "Premium quality",
  "Get yours today",
  "Take the first step",
  "Made for [adjective] [noun]",
  "The kind of [noun] that...",
  "For people who [verb]",
  "Done settling for...",
  "Actually want...",
  "The one that...",
];

// The single most damaging fabrication: invented social proof. A made-up
// "10/10" or "thousands switched" reads as the strongest line in the ad and
// then collapses the moment the user clicks through and finds no reviews —
// it torches trust AND is a Meta/FTC liability. The "Every specific claim
// must cite a source" rule covers this in principle, but social proof is
// where the model defaults to inventing, so it gets its own hard rule. The
// fabricationGuard detector enforces it deterministically after generation.
export const ANTI_FABRICATION_RULE =
  '- NEVER invent social proof. A customer count ("thousands of pet parents", "9,000 sold"), a rating or score ("10/10", "5 stars", "★★★★★"), or a ranking ("#1", "best-selling", "top-rated") may ONLY appear if a real review or sales fact backs it AND that slot cites the source. If the voice anchors contain no reviews or sales numbers, you may NOT claim counts, ratings, or popularity at all — earn the click another way (the problem, a real product spec, the offer). Product specs and prices ("24-hour cold", "$39") are fine; invented popularity is not.';

export const VOICE_ANCHOR_PRIORITY = `
You have the following voice anchors, in order of authority for this brand:
  1. brand_voice_examples (highest — user-curated voice samples)
  2. customer reviews (real customer voice; concrete language)
  3. past winning angles (proven for this product)
  4. landing_page excerpts (brand's self-description)
  5. product description
  6. brand_voice rules + tone_descriptors (declared rules)

Use the highest-authority signal available as your primary voice anchor.
Triangulate with lower-authority signals to fill gaps.
If signals conflict, lean on the higher-authority signal. Don't paper over it.
Never fabricate quotes, stats, or claims not present in this context.
`.trim();

export const DEFAULT_TONE = `## Default tone
Write like a smart founder texting a friend who asked about this product — direct, concrete, second person, contractions, real speech. Never agency-creative or "premium" brochure voice; if a line reads like a brochure, rewrite it.`;

export function buildAdPrompt({ ctx, angle, adIndex, priorAdsInAngle = [], corrections = [], directedHook = null, cardArgument = null, hookIsOnImage = true }) {
  const business = ctx.business || {};
  const brand = ctx.brand || {};
  const product = ctx.product || null;

  // Pick the framework from the angle FIRST (user-approved at proposal
  // time), then awareness fallback. The angle's body_framework is the
  // load-bearing decision the user reviewed — generation must honor it.
  const framework = frameworkForAngle(angle);
  const headlineStrategy = angle?.headline_strategy || null;
  const angleStrategy = angle?.angle_strategy || null;

  // Objective posture — what THIS ad is trying to make happen. Sales/leads drive
  // a conversion; traffic/awareness/engagement do not, so the ASK, the CTA, and
  // the whole frame change. Defaults to Sales when the objective is absent, which
  // reproduces the legacy purchase-funnel prompt byte-for-byte.
  const posture = creativeObjectivePosture(ctx.plan?.objective);

  // The confirmed offer (P3). When a promotion is running, it must reach the
  // copy — the promo used to show on the brief and vanish from the ads. The
  // directive keeps the body angle-led and lands the offer at the close.
  const offerBlock = renderOfferDirective({ offer: ctx.plan?.offer || null, posture, angleStrategy, adIndex });

  const brandContext = creativeBrandContext(ctx);

  const voiceAnchorBlock = renderVoiceAnchors(ctx.voice_anchors || []);
  const priorAdsBlock = renderPriorAds(priorAdsInAngle);
  const gapBlock = renderGaps(ctx.gaps || []);
  const slopBlocklist = [
    ...GLOBAL_SLOP_BLOCKLIST,
    ...(brand.words_to_avoid || []),
  ].join(", ");

  const slotBlock = renderFrameworkSlots(framework);
  const fewShot = renderFewShot(framework, business.industry);

  // The hook to lead with. Prefer the per-ad hook the brief pass authored
  // (distinct across the angle's ads); fall back to the angle's approved hook;
  // else null. When present, the copy DELIVERS this exact line instead of
  // picking a hook move from scratch — that's what stops the "same bland opener
  // every run" convergence (the approved creative was being discarded).
  // ⚠️ A CAROUSEL CARD THAT IS NOT THE HOOK CARD MUST NOT FALL BACK TO THE
  // ANGLE'S HOOK. This fallback is right for a single ad and was the second half
  // of the repeated-carousel bug: the caller stopped passing directedHook to the
  // later cards, and each one landed here and picked up `angle.hook` anyway — so
  // three cards were still all told to deliver one line. Dogfooded 2026-08-17:
  // "$59/month. Agency-level AI." / "Agency-level Meta AI for $59/mo" /
  // "$59/month. Agency-level Meta AI." A card with its own beat writes to that
  // beat, and only the hook card leads with the hook.
  const beat = typeof cardArgument === "string" ? cardArgument.trim() : "";
  const leadHook =
    (typeof directedHook === "string" && directedHook.trim()) ||
    (beat ? null : (typeof angle?.hook === "string" && angle.hook.trim())) ||
    null;
  const beatBlock = beat
    ? [
        "## THIS CARD'S JOB IN THE CAROUSEL — write to THIS, not to the ad's overall hook",
        beat,
        "The reader has already seen the cards before this one. Say something they do NOT already "
        + "know: a different fact, a different angle on the argument, a different reason. Restating "
        + "the previous card in new words wastes the swipe and is the single worst thing this card "
        + "can do.",
      ].join("\n")
    : null;
  /**
   * ## ⚠️ THIS BLOCK USED TO ORDER THE DUPLICATION THE SCHEMA FORBIDS
   *
   * It said "Open the ad with this exact hook as the HOOK slot", and `renderAlternates`
   * said every alternate "must still open on" it. But `directedHook` is the cohort
   * brief's hook, which is ALSO the line burned into the picture — so the body was
   * ordered to open by repeating the image, and all four rotating variants were
   * ordered to open identically.
   *
   * Live 2026-09-10, all four bodies began "$3k/month for someone to run your Meta
   * ads. Or $59." — the exact words stacked centre-frame in the image. Of 125 visible
   * characters, 50 were a sentence the reader was already looking at, and the four
   * variants Meta rotates between were interchangeable for their first third.
   *
   * The hook still binds: its argument is the ad's argument and the model may not
   * swap it. What it no longer does is bind the first sentence.
   */
  const hookBlock = leadHook
    ? [
        "## The HOOK this ad argues — this is the approved creative; DELIVER its argument, do not invent a new one",
        `The approved hook is: "${leadHook}"`,
        hookIsOnImage
          ? "⚠️ THAT LINE IS ALREADY ON THE PICTURE. Do NOT open the body by repeating it. The reader is looking at it, and repeating it spends a third of the only space you have saying something they have just read. START WHERE IT LEAVES OFF: the body's first line takes the hook as given and moves to what it means, what changes, or the proof."
          : "Open the body on this hook.",
        "Keep its idea, specificity, and angle. Do NOT swap it for a different hook move or a different argument. Every slot pays this hook off.",
      ].join("\n")
    : (beat ? null : renderHookMoves(framework));

  // When a prior attempt at this exact ad invented social proof, lead with
  // the correction so the regen can't repeat it. Filtered out (null) on the
  // normal first-pass path.
  const correctionsBlock = corrections?.length
    ? [
        "## FIX REQUIRED — a prior attempt at THIS ad invented unverifiable claims. Do NOT repeat them:",
        ...corrections.map((c) => `- Remove: "${c.text}"${c.reason ? ` — ${c.reason}` : ""}`),
        "Rewrite WITHOUT any invented count, rating, ranking, or popularity claim. With no real review or sales data, earn attention through the problem, a real product spec, or the offer — not fake proof.",
        "",
      ].join("\n")
    : null;

  return [
    correctionsBlock,
    `Generate copy for ONE Meta ad. Produce a single JSON object matching the schema.`,
    "",
    // Near the top on purpose: which language to write in governs every field
    // below it, and a rule buried under the framework slots gets skimmed.
    languageDirective(ctx.market) || null,
    "",
    "## How to think (do this in strategy_reasoning, BEFORE writing the fields)",
    `1. Confirm the audience awareness level: ${angle.awareness || "(unknown — assume problem-aware)"}`,
    `2. Confirm the framework you'll use: ${framework.id} — ${framework.name}`,
    `3. For each slot in the framework, name the voice anchor or brand fact you'll cite (or "none" if the slot doesn't require citation).`,
    `4. Plan how to differentiate from prior ads in this angle (see Ad position below).`,
    `5. THEN write the slot breakdown and the other fields.`,
    "",
    `## Objective — what THIS ad must drive: ${posture.drives}`,
    `This is a ${posture.label} campaign. ${posture.ask_framing} When the framework has an ASK slot, frame it to THIS objective (do not write a "buy now" ASK on a non-sales objective). Every beat serves this objective, not a generic purchase.`,
    "",
    "## Angle (every line must follow this)",
    `Label: ${angle.label}`,
    angleStrategy
      ? `Angle strategy (the motivation this entire ad attacks): ${angleStrategy} — ${angleStrategyGuidance(angleStrategy)}\n  Every slot must serve this lever. The HOOK leads with this lever's tension; the PAYOFF promises this lever's result; PROOF backs that result; the ASK closes on it.`
      : null,
    angle.framework ? `Framework (from angle): ${angle.framework}` : null,
    `Body framework to USE: ${framework.id} (${framework.name})`,
    angle.awareness ? `Awareness level: ${angle.awareness}` : null,
    angle.rationale ? `Rationale: ${angle.rationale}` : null,
    "",
    offerBlock,
    "## Body structure — fill each slot in order",
    slotBlock,
    "",
    beatBlock,
    hookBlock,
    "Emit the body as primary_text_breakdown: an array with one entry per slot above, in order. Each entry has { slot, text, source }. The schema-required primary_text field must equal the breakdown's text values joined by single spaces.",
    "",
    fewShot,
    "",
    "## Ad position",
    `This is ad ${adIndex + 1} within this angle.`,
    // Key off the RENDERED block, not the array — an unbuilt box on the same
    // angle has no opener to avoid, and claiming otherwise left the model
    // staring at an empty list under a "must differ from these" heading.
    priorAdsBlock
      ? `Prior ads in this angle have already used these opening lines. Your HOOK must open differently (different move, different specificity, different emotion):`
      : "This is the first ad in the angle. Set the voice for the rest.",
    priorAdsBlock,
    "",
    "## Voice anchor priority",
    VOICE_ANCHOR_PRIORITY,
    "",
    voiceAnchorBlock,
    "",
    "## Brand context",
    brandContext || "(no brand context available)",
    product
      ? `\n## Product — write ONLY about this. Every line of copy must be about this exact product, not the category in general.\nName: ${product.title}${
          product.description
            ? `\nWhat it is: ${product.description}`
            : "\n(No description on file. Anchor on the product name + voice anchors + brand context. Do NOT invent specific features, materials, or use cases this product may not have.)"
        }`
      : null,
    "",
    DEFAULT_TONE,
    "",
    ...renderLengthGuidance(),
    "",
    "## Hard rules",
    `- DO NOT use these words/punctuation: ${slopBlocklist}`,
    `- DO NOT use these patterns (they sound deep but say nothing):`,
    ...ANTI_SLOP_PHRASES.map((p) => `    • ${p}`),
    `- Every "specific claim" (number, time, percentage, material, named feature) must be traceable to a voice anchor or brand fact. Set the slot's "source" field to "review:<id>" or "brand_fact:<key>" or "product:<field>". Never fabricate.`,
    ANTI_FABRICATION_RULE,
    `- CTA: pick from the Meta enum, matched to this ${posture.label} objective. ${posture.cta_guidance}`,
    "",
    "## Headline",
    `One concrete sentence under ${META_LIMITS.headline.display_max} chars.`,
    headlineStrategy
      ? `Strategy locked at angle time: ${headlineStrategy}. ${headlineStrategyGuidance(headlineStrategy)} Use this strategy — the user approved it.`
      : `Apply ONE of these strategies (pick the one the angle + anchors support best). The phrasings below are generic illustrations from unrelated products — do NOT copy them, write for THIS product:
- Number anchor: lead with a specific number ("24-hour cold", "200 miles per pair").
- Contradiction: name what's expected then break it ("A bottle the sun can't warm").
- Question: a real user question, not rhetorical ("Why is your water warm by noon?").
- Identity: address the user's identity ("For people who hate warm water").
- Counterintuitive: a claim that seems wrong but resolves ("Colder after 12 hours, not warmer").
- Benefit-specific: direct benefit + ONE specific qualifier ("Still iced after a full workday").`,
    `Forbidden: hollow benefit claims like "Premium quality" or "Best in class".`,
    gapBlock,
    "",
    renderAlternates(leadHook, angle?.label || null, hookIsOnImage),
    "",
    "Write now. Strategy reasoning FIRST, then the slot breakdown, then the other fields.",
  ].filter(Boolean).join("\n");
}


/**
 * The block that asks for the OTHER wordings.
 *
 * ⚠️ THIS IS THE PLACE THE ANGLE TEST GOES TO DIE IF THE FRAMING IS WRONG. Ask a
 * model for "5 headlines" and it writes five different ARGUMENTS, because that is
 * what makes five headlines feel like a good answer. Five arguments inside one
 * ad is Dynamic Creative, and it makes "which angle worked" unanswerable — the
 * exact failure a campaign-wide offer caused one level up when it argued in all
 * three ads at once. So the ask is framed as one argument said several ways, and
 * copyVariants.js drops anything that ignores it rather than trusting the prose.
 *
 * The reason is stated, not just the rule: a model told WHY variants exist writes
 * better ones than a model handed a quota.
 */
export function renderAlternates(leadHook, angleLabel, hookIsOnImage = true) {
  return [
    "## Then write the OTHER wordings (primary_text_alternates, headline_alternates)",
    "Meta accepts up to 5 primary texts and 5 headlines on one ad and chooses between them for "
    + "every single person who sees it, forever. It is not a test that picks a winner and stops. "
    + "So these are not throwaways: on a long-running ad most of the impressions will be served "
    + "with one of them, and a lazy alternate is a lazy ad for most of the people who see it.",
    "SAME ARGUMENT, DIFFERENT WORDS. Every alternate carries the identical angle, the identical "
    + "promise and the identical facts as the copy you just wrote. What changes is how it is said: "
    + "a different opening move, a shorter or longer build, a cooler or warmer tone. What must NOT "
    + "change is what the ad is arguing. The other ads in this campaign are running to find out "
    + "which ARGUMENT wins, and an ad that makes four arguments at once tells us nothing about any "
    + "of them.",
    angleLabel
      ? `THE TEST: read each alternate back and ask whether it would fit just as well on a `
        + `different ad in this campaign. If it would, it is not a wording of "${angleLabel}" — it `
        + `is the brand's general pitch, and it belongs on none of them. Rewrite it until it could `
        + `only be this ad.`
      : null,
    "Never add a price, a percentage, a multiple, a customer count or an offer that is not already "
    + "in the copy above. An alternate that introduces one is thrown away before it reaches Meta.",
    "Never hand back the same line with a word swapped. Two wordings that share nearly every word "
    + "teach Meta nothing, and one of them is thrown away.",
    // ⚠️ WAS "must still open on <hook>", which made all four variants identical for
    // their first sentence AND made every one of them repeat the picture. See the
    // hookBlock header. What must survive is the ARGUMENT, not the opening words.
    leadHook
      ? (hookIsOnImage
        ? `Every alternate argues the same hook ("${leadHook}") without reprinting it — that line is on the picture, so an alternate that opens on it is spending its best space twice. Open each one somewhere different.`
        : `The approved hook stays. Every primary_text alternate must still open on "${leadHook}" — vary everything after it, not the line itself.`)
      : null,
  ].filter(Boolean).join("\n");
}

/**
 * Build the brand-context block from a creative-phase ctx. Shared by the
 * single-ad prompt and the cohort prompt so both feed the model identical
 * brand framing. Pure — derived entirely from ctx.business + ctx.brand.
 */
export function creativeBrandContext(ctx) {
  const business = ctx.business || {};
  const brand = ctx.brand || {};
  return formatBrandContext(
    {
      business_name: business.name,
      industry: business.industry,
      business_description: business.description,
      target_audience: business.target_audience,
      website_url: business.source_url,
      brand_voice: brand.voice,
      tone_descriptors: brand.tone_descriptors,
      value_props: brand.value_props,
      words_to_avoid: brand.words_to_avoid,
      ad_guidance: brand.ad_guidance,
      brand_voice_examples: brand.voice_examples,
      pain_points: brand.pain_points,
      use_cases: brand.use_cases,
      brand_story: brand.story,
      positioning_notes: brand.positioning,
      restricted_topics: brand.restricted_topics,
    },
    { mode: "creative" },
  );
}

/**
 * Render the framework's slot list as numbered prompt instructions. The
 * model will produce primary_text_breakdown with these slot names in
 * this order.
 */
export function renderFrameworkSlots(framework) {
  const slots = framework?.slots || [];
  if (!slots.length) {
    return "(no slots defined for this framework — write a single HOOK slot then stop)";
  }
  return slots.map((s, i) => {
    const cite = s.requires_citation
      ? ' [REQUIRES CITATION — set source field to "review:<id>" / "brand_fact:<key>" / "product:<field>"]'
      : "";
    return `${i + 1}. ${s.name}${cite}\n   Purpose: ${s.purpose}`;
  }).join("\n\n");
}

/**
 * One worked example per framework. Anchors the model on slot voice +
 * length + citation format.
 *
 * The example is picked at render time from HPPA_BODY_EXAMPLES so its
 * category is GUARANTEED to differ from the brand's industry — an
 * in-category example bleeds its subject into the output (a pet brand's
 * copy came out about pee pads because the example was pee pads). The real
 * product grounding comes from the "## Product" section, not from here.
 *
 * Anthropic best practice: 1-3 few-shot examples reliably outperform
 * even very long instruction-only prompts for structured output.
 */
export function renderFewShot(framework, brandIndustry) {
  /**
   * ⚠️ THIS USED TO RETURN "" FOR EVERY FRAMEWORK BUT HPPA, which was correct only while
   * HPPA was the only framework that could be selected. Now that the awareness ladder
   * actually routes to BAB / PROOF_REVERSAL / OFFER_URGENCY, an early return here would
   * mean the three new rungs generate with no worked example at all — and the header
   * above says plainly that one to three few-shots beat even very long instruction-only
   * prompts. That would have made every solution-aware ad worse than the HPPA ad it
   * replaced, while looking like an upgrade.
   *
   * A framework with no example set still returns "" — that is the honest fallback, and
   * getFrameworkExamples returning null is what a stub (PAS, AIDA) should do.
   */
  const examples = BODY_EXAMPLES_BY_FRAMEWORK[framework?.id];
  if (!examples?.length) return "";
  const ex = pickContrastingExample(examples, brandIndustry);
  const lines = [
    `## Worked example (${framework.id} — a ${ex.category}, a DIFFERENT product in an UNRELATED category)`,
    `Shows STRUCTURE, length, and citation format ONLY. Never mention a ${ex.category} or any detail from this example in your output. Write exclusively about the product in the '## Product' section below.`,
    "",
    "primary_text_breakdown:",
  ];
  for (const s of ex.breakdown) {
    lines.push(`  - slot: ${s.slot}`);
    lines.push(`    text: ${JSON.stringify(s.text)}`);
    lines.push(`    source: ${s.source ? JSON.stringify(s.source) : "null"}`);
  }
  const joined = ex.breakdown.map((s) => s.text).join(" ");
  lines.push("");
  lines.push(`primary_text: ${JSON.stringify(joined)}  (${joined.length} chars — note how short)`);
  lines.push("");
  lines.push(`headline: ${JSON.stringify(ex.headline.text)}  (${ex.headline.strategy} strategy, ${ex.headline.chars} chars)`);
  lines.push("");
  lines.push(`cta: ${JSON.stringify(ex.cta)}`);
  lines.push("");
  lines.push(`Notice: ${ex.notice}`);
  return lines.join("\n");
}

/**
 * Render the framework's HOOK moves as a prompt block. The HOOK slot must
 * pick exactly one. Only emitted for frameworks that lead with a HOOK slot
 * (HPPA) — other frameworks return empty so the block doesn't appear.
 */
export function renderHookMoves(framework) {
  const hasHook = (framework?.slots || []).some((s) => s.name === "HOOK");
  if (!hasHook) return "";
  const lines = [
    "## Hook moves — the HOOK slot must pick exactly ONE and lead with it",
    "A scroll-stopper lands in ~2 seconds, which is the first 5-7 words. Front-load the charge — no windup.",
    "The quoted line after each move is from an UNRELATED product — it shows the MOVE only. NEVER reuse its words or subject; write the hook for THIS product.",
    ...HOOK_MOVES.map((m) => `- ${m.name}: ${m.how}`),
    "BANNED openers: scene-setting (\"You spent hours getting your place right...\") and category leads (\"Stylish shoppers everywhere...\"). The interesting word must come FIRST, not at the end of the sentence.",
    "",
  ];
  return lines.join("\n");
}

/**
 * Render the campaign's confirmed offer as a per-ad directive, or null when no
 * promotion runs. The offer (P3) is the highest-leverage lever and the one
 * strategic decision that reached the brief + economics but never the ad copy —
 * the promo showed on the plan and disappeared from the ads. This puts it in the
 * copy WITHOUT turning every hook into a discount shout: the body still sells the
 * angle, and the offer lands at the close as the reason to act, framed to the
 * objective, with GET_OFFER as the natural CTA. An `offer` angle leads with the
 * deal outright. The description is written verbatim — never embellished.
 */
export function renderOfferDirective({ offer, posture, angleStrategy = null, adIndex = null }) {
  const description = typeof offer?.description === "string" ? offer.description.trim() : "";
  if (!description) return null;

  // ⚠️ AN OFFER PINNED TO ONE AD REACHES ONLY THAT AD. Campaign-wide is still the
  // default (null), because a real promotion belongs in every ad. But when the
  // deal IS one of the angles, every ad closing on it turns the variable the
  // owner asked to measure into a constant.
  //
  // Live 2026-08-18: the owner asked for three angles and the third was a
  // 3-month money-back challenge. offerMatchesAngle flagged it, Blot asked, the
  // owner said "keep it one angle", Blot said "Confirmed" — and built with the
  // offer campaign-wide anyway, because scoping it to one ad was not expressible.
  // The refund line took the DESCRIPTION on all three ads and the HEADLINE on the
  // pain ad. A three-way test measured nothing.
  const pinnedTo = Number.isInteger(offer?.applies_to_ad_index) ? offer.applies_to_ad_index : null;
  if (pinnedTo !== null && pinnedTo !== adIndex) return null;

  const lines = [
    "## Offer — a real promotion is running on this campaign",
    `The deal, in the brand's words: "${description}"`,
    "Write it truthfully. Do NOT embellish it or invent terms, dates, or amounts beyond this exact line.",
  ];
  // Reads the name the SCHEMA writes. This was `new_customers_only` (plural), a
  // field nothing sets, so the new-customers-only disclosure had never once fired.
  if (offer.new_customer_only || offer.new_customers_only) {
    lines.push("This deal is for NEW / first-time customers only — say so wherever the copy could imply everyone gets it, so the ad stays honest.");
  }
  if (pinnedTo !== null) {
    lines.push(`This deal is pinned to THIS ad only — the campaign's other ads argue their own angle and must not mention it. It is the reason to act here.`);
  }
  if (angleStrategy === "offer") {
    lines.push("This ad's angle IS the offer: lead the HOOK with the deal and pay it off through the body, framed to THIS objective. Use GET_OFFER as the CTA.");
  } else {
    lines.push("Keep the body true to the angle above — do NOT turn the hook into a discount shout. Land the offer where the ad CLOSES, as the reason to act, framed to THIS objective (a sales ad closes the purchase with it, a traffic ad teases it as the reason to click, an awareness ad just makes it memorable). Use GET_OFFER as the CTA where the objective allows a conversion CTA.");
  }
  return lines.join("\n");
}

/**
 * Shared "Length guidance" block — used by both the single-ad prompt and the
 * cohort prompt so they frame length identically. The key idea for HPPA: the
 * HOOK + PAYOFF must both fit inside Meta's first ~125 chars (the "...See more"
 * cut) so the scroll-stopper and the promise show above the fold; PROOF + ASK
 * are the reward for expanding. Returns an array of lines.
 */
/**
 * ## ⚠️ THIS FUNCTION USED TO INSTRUCT THE MODEL TO OVERRUN, IN ITS OWN ARITHMETIC
 *
 * It said HOOK + PAYOFF must both land inside 125 chars, then set per-beat targets
 * of HOOK ≤60 and PAYOFF ≤80. Sixty plus eighty is a hundred and forty. The next
 * line then said the whole body "lands around 200 chars" against that same 125-char
 * cut, and named 2,200 as the cap. A model obeying every number here still shipped
 * copy that truncated, which is what happened: all eight bodies on live plan
 * 6dfaf726 ran 185-267 chars.
 *
 * The whole body now fits on screen. The budget is real and it adds up.
 *
 * ⚠️ AND THE BODY MAY NOT REPEAT THE IMAGE. The angle's hook was being written into
 * the picture AND used verbatim as the opening sentence of every body, so on ad 1
 * sixty-seven of the hundred and twenty-five visible characters were a sentence the
 * reader was already looking at. Removing that duplication recovers half the visible
 * window without compressing the argument at all, which is why the budget below is
 * tight but not cramped.
 */
export function renderLengthGuidance() {
  const cap = META_LIMITS.primary_text.display_max;
  return [
    "## Length — the whole body has to fit on screen",
    `Meta cuts the feed at ${cap} characters with "...See more", and almost nobody taps it. So ${cap} characters is not the point your copy gets cut off, it is the whole space you have. Write the complete argument inside it: hook, what changes, and the ask.`,
    `Per-beat budget, and it adds up: 40 + 36 + 26 + 19 is 121, plus the spaces between them, inside ${cap}. Four beats is not a requirement — three that land beat four that are each a word short of making sense.`,
    "Do NOT open the body by repeating the sentence that appears on the image. The reader is looking at it. Repeating it spends a third of everything you have saying something they have already read. Start where that sentence leaves off.",
    `- headline: hard limit ${META_LIMITS.headline.display_max} chars. It has to argue THIS ad's angle. A headline that would fit any product ("You ship. That's it.") sells nothing and will be rejected.`,
    `- description: ALWAYS write one — a short, concrete support line under the headline (offer, guarantee, specific proof), not a restatement of it. ≤${META_LIMITS.description.display_max} chars.`,
    "Ruthlessly cut filler. One concrete line beats two vague ones. Never pad to fill the budget: coming in under it is a win, not a gap.",
  ];
}

export function renderVoiceAnchors(anchors) {
  if (!anchors.length) return "## Voice anchors\n(none available — generate conservatively from category norms)";
  const lines = ["## Voice anchors (use in priority order)"];
  for (const a of anchors) {
    lines.push(`\n### ${a.type} (authority: ${a.authority})`);
    if (a.type === "brand_voice_examples") lines.push(...a.examples.map((e) => `- "${e}"`));
    else if (a.type === "reviews") lines.push(...a.reviews.map((r) => {
      const idPart = r.id ? ` [id: review:${r.id}]` : "";
      return `- ${r.rating}★ ${r.verified ? "(verified) " : ""}— "${r.body}"${idPart}`;
    }));
    else if (a.type === "past_winners") {
      if (a.winning_angles.length) lines.push(`Winning angles: ${a.winning_angles.join(", ")}`);
      if (a.losing_angles.length) lines.push(`Losing angles (avoid): ${a.losing_angles.join(", ")}`);
      if (a.creative_insights?.length) lines.push(`Insights:`, ...a.creative_insights.map((i) => `- ${i}`));
    } else if (a.type === "landing_page") lines.push(...a.excerpts.slice(0, 6).map((e) => `- [${e.type}] ${e.text}`));
    else if (a.type === "product_description") lines.push(a.text);
    else if (a.type === "brand_voice") {
      if (a.rules?.length) lines.push(`Rules: ${a.rules.join(", ")}`);
      if (a.tone?.length) lines.push(`Tone: ${a.tone.join(", ")}`);
    }
  }
  return lines.join("\n");
}

/**
 * The opening line of an ad we've already written for this angle.
 *
 * Callers hand this raw cohort-draft rows (that's the shape they have), which
 * carry the opener at copy.primary_texts[0].text — not the `opening` field this
 * once assumed. Reading only `opening` meant every prior ad rendered as
 * "(empty)", so the de-duplication instruction below was pointing at nothing and
 * ads on the same angle kept opening the same way. Accept both shapes.
 */
function priorAdOpening(a) {
  if (typeof a?.opening === "string" && a.opening.trim()) return a.opening.trim();
  const text = a?.copy?.primary_texts?.[0]?.text;
  return typeof text === "string" && text.trim() ? text.trim() : null;
}

function renderPriorAds(priorAds) {
  const lines = (priorAds || [])
    .map(priorAdOpening)
    .filter(Boolean)
    // Only the opener matters here, and a full primary text would swamp the
    // prompt with three ads' worth of body copy.
    .map((opening, i) => `- Ad ${i + 1} opened with: "${opening.split("\n")[0].slice(0, 200)}"`);
  return lines.join("\n");
}

export function renderGaps(gaps) {
  if (!gaps.length) return "";
  const out = ["", "## Be careful — these signals are missing"];
  if (gaps.includes("no_reviews")) out.push("- No real customer reviews available. Don't fabricate quotes or testimonials. Do NOT state any customer count, star rating, score, ranking, or 'loved by / thousands of' claim — there is no data behind it, and no angle (especially social_proof) may make a numeric popularity claim. Draw your HOOK and PROOF from pain_points / landing_page / product specs, not user voice.");
  if (gaps.includes("first_campaign")) out.push("- No past campaign data. Don't claim 'best-seller' or 'most popular' without evidence.");
  if (gaps.includes("sparse_brand_voice")) out.push("- Limited brand voice signal. Stay close to value props verbatim. Conservative tone.");
  if (gaps.includes("no_scraped_pages")) out.push("- No landing page content scraped.");
  if (gaps.includes("no_product_description")) out.push("- No product description. Don't invent product features for the PROOF slot.");
  return out.join("\n");
}
