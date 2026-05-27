/**
 * Copy frameworks — slot architectures Blot uses to generate primary text.
 *
 * Every framework here is a NAMED LIST OF SENTENCE PURPOSES, not a voice
 * or a style. Hormozi, Ogilvy, and the rest of the marketing canon all
 * teach variations of the same idea: great copy has slots, each slot has
 * a job, and the writer's job is to satisfy each slot's job in sequence.
 *
 * Why this exists: the LLM has been trained on every marketing book ever
 * written, but its default output drifts toward generic ad-speak because
 * the training data is dominated by mediocre online copy. Constraining
 * generation to a named slot architecture forces the model to apply
 * structure it already knows but won't reach for unprompted.
 *
 * Used by:
 *   buildAdPrompt.js: turns the framework's slots into sentence-by-sentence
 *     prompt instructions ("Sentence 1 (PROBLEM): ...")
 *   singleAdSchema.js: schema requires primary_text_breakdown with one
 *     entry per slot, so the generator can't skip steps
 *   validateGeneratedAd: checks that required-citation slots have a source
 *
 * Awareness ladder → framework mapping (Schwartz):
 *   unaware       → PAS (cold audience needs pain named first)
 *   problem_aware → PAS (knows pain, needs mechanism)
 *   solution_aware → BAB (shopping, needs transformation)
 *   product_aware → PROOF_REVERSAL (knows you, needs proof + risk reversal)
 *   most_aware    → OFFER_URGENCY (ready to buy, needs reason now)
 *
 * v1 ships PAS only. The other frameworks are stubbed for the extension
 * step — design is locked, slots aren't filled in until we validate PAS
 * end-to-end first.
 */

/**
 * @typedef {Object} Slot
 * @property {string} name - Short uppercase identifier ("PROBLEM").
 * @property {string} purpose - Sentence-purpose description the prompt
 *   injects verbatim. Written in second person to address the model
 *   ("Name the pain in the user's exact words.").
 * @property {boolean} requires_citation - When true, the generator must
 *   set `source` on this slot's breakdown entry (review id, brand fact
 *   key, or product field). Validator warns when missing.
 * @property {string} [example] - Short example sentence for the few-shot.
 *   Kept generic enough to not steer voice but specific enough to anchor
 *   the slot's job.
 */

/**
 * Problem-Agitate-Mechanism-Stake.
 *
 * v1 default for unaware + problem-aware angles. Four slots:
 *   1. Problem  — name the pain concretely, in user language
 *   2. Agitate  — the consequence of leaving it unfixed
 *   3. Mechanism — HOW the product solves it (the actual feature/process)
 *   4. Stake    — low-friction CTA (try / risk reversal)
 *
 * Why mechanism instead of plain solution: "Solution" lets the model write
 * "our product fixes this" (slop). "Mechanism" forces it to name HOW —
 * which forces specificity ("5-layer moisture lock" not "advanced design").
 */
export const PAS = {
  id: "PAS",
  name: "Problem-Agitate-Mechanism-Stake",
  description: "Cold or problem-aware audience. Lead with the user's pain in their words, then mechanism + low-stakes CTA.",
  slots: [
    {
      name: "PROBLEM",
      purpose: "Name the specific pain in the user's actual review language. One sentence. Concrete moment or sensation, not abstract category.",
      requires_citation: true,
      example: "Your pup's pee soaks through cheap pads onto the hardwood every single morning.",
    },
    {
      name: "AGITATE",
      purpose: "The consequence of leaving it unfixed. One short sentence. Should make the reader feel the cost of the status quo without exaggerating.",
      requires_citation: false,
      example: "The smell lingers for days no matter how much you scrub.",
    },
    {
      name: "MECHANISM",
      purpose: "HOW the product solves the problem. Name the specific feature or process (a number, material, time, or technology). Must cite the brand fact, product spec, or review that documents the mechanism.",
      requires_citation: true,
      example: "Our 5-layer absorbent lock traps moisture in under 3 seconds.",
    },
    {
      name: "STAKE",
      purpose: "Low-friction next step. Mention the risk-reversal (free returns, money-back, trial) if the brand offers one. One short sentence.",
      requires_citation: false,
      example: "Try a pack — full refund if your floors aren't dry.",
    },
  ],
};

// ── Stubs for upcoming frameworks (v2 — fill out once PAS validates) ───
// Kept as exports with TODO so the registry shape is locked and downstream
// imports compile. Switch the awareness mapping over as each one ships.

export const BAB = {
  id: "BAB",
  name: "Before-After-Bridge",
  description: "Solution-aware audience. Paint the current state, the transformed state, then the product as the bridge.",
  slots: [], // TODO(slot-arch v2): define before/after/bridge slots
};

export const AIDA = {
  id: "AIDA",
  name: "Attention-Interest-Desire-Action",
  description: "Generic high-funnel structure. Use sparingly — PAS and BAB hit harder for ecom.",
  slots: [], // TODO(slot-arch v2)
};

export const PROOF_REVERSAL = {
  id: "PROOF_REVERSAL",
  name: "Proof + Risk Reversal",
  description: "Product-aware audience. Lead with social proof, end with the guarantee.",
  slots: [], // TODO(slot-arch v2)
};

export const OFFER_URGENCY = {
  id: "OFFER_URGENCY",
  name: "Offer + Urgency",
  description: "Most-aware audience. Lead with the specific offer, stack value, justify acting now.",
  slots: [], // TODO(slot-arch v2)
};

export const FRAMEWORKS = {
  PAS,
  BAB,
  AIDA,
  PROOF_REVERSAL,
  OFFER_URGENCY,
};

/**
 * Framework ids as a flat list. Used by zod enum on the angle proposal
 * schema so Blot must pick from the registered set, and by the validator
 * to confirm a stored framework_id is one we know how to render.
 */
export const FRAMEWORK_IDS = Object.keys(FRAMEWORKS);

/**
 * Headline strategies — parallel to body frameworks but for the title
 * field. Picked at angle-proposal time so the user can review the mix
 * (one of these is what Blot is committing to BEFORE generation), and
 * so the cohort has built-in headline diversity across angles.
 *
 *   number_anchor   — lead with a specific number ("3-second cleanup")
 *   contradiction   — name what's expected then break it ("Pads that smell like nothing")
 *   question        — a real user question, not rhetorical ("Why do most pads leak?")
 *   identity        — address the user's identity ("For owners who hate the smell")
 *   counterintuitive — a claim that seems wrong but resolves ("Stronger after 8 hours")
 *   benefit_specific — direct benefit + ONE specific qualifier (number/sense/time)
 *                      ("Softer after 30 washes"). Different from a hollow
 *                      benefit claim because of the specific qualifier.
 *
 * Generic benefit claims ("Premium quality", "Best in class") are NOT a
 * strategy — they're the absence of one. The prompt forbids them.
 */
export const HEADLINE_STRATEGIES = [
  "number_anchor",
  "contradiction",
  "question",
  "identity",
  "counterintuitive",
  "benefit_specific",
];

const HEADLINE_STRATEGY_GUIDANCE = {
  number_anchor: "Lead with a specific number (time, percentage, count, material). Example: '3-second cleanup'.",
  contradiction: "Name what's expected, then break it. Example: 'Pads that smell like nothing'.",
  question: "A real question your audience would search. Example: 'Why do most pads leak?' Not rhetorical.",
  identity: "Address the user's identity / situation. Example: 'For owners who hate the smell'.",
  counterintuitive: "A claim that seems wrong but resolves once explained. Example: 'Gets stronger after 8 hours'.",
  benefit_specific: "Direct benefit + ONE specific qualifier (number/sense/time). Example: 'Softer after 30 washes'. Not 'Premium softness'.",
};

export function headlineStrategyGuidance(id) {
  return HEADLINE_STRATEGY_GUIDANCE[id] || HEADLINE_STRATEGY_GUIDANCE.benefit_specific;
}

/**
 * Angle strategies — the strategic MOTIVATION an angle attacks.
 *
 * This is the layer ABOVE body_framework and headline_strategy. Where
 * body_framework picks STRUCTURE (PAS slot architecture) and
 * headline_strategy picks TECHNIQUE (number anchor vs question), the
 * angle_strategy picks the BUYER MOTIVATION the entire ad attacks.
 *
 * Why this exists: without it, a cohort of 8 angles tends to be 8
 * framings of the same motivation (e.g. all "design-conscious identity"
 * variations). Each angle ships, all the data converges, and the test
 * teaches nothing because every ad attacked the same lever. Forcing
 * angle_strategy diversity ensures the cohort tests genuinely different
 * hypotheses about WHY the buyer should care.
 *
 * Marketing canon ties: this is what older copywriting books call the
 * "primary appeal" or "dominant emotion" — the lens through which the
 * benefit is framed. Hormozi calls it the "core desire being attacked";
 * Ogilvy called it the "promise."
 *
 * Pick one per angle. Across an N-angle cohort, MAXIMIZE diversity —
 * propose at most one angle per strategy when N ≤ 8.
 */
export const ANGLE_STRATEGIES = [
  "pain",
  "desire",
  "time_saving",
  "effort_saving",
  "identity",
  "status",
  "risk_reversal",
  "social_proof",
  "novelty",
  "authority",
  "cost_value",
];

const ANGLE_STRATEGY_GUIDANCE = {
  pain: "Attacks a specific painful moment or recurring frustration. Puts language on something the audience feels but hasn't named.",
  desire: "Ignites aspiration. Shows what life looks like once this is solved — the version of themselves or their world they want.",
  time_saving: "Sells hours back. Quantifies the time the audience gets back per week/month/year.",
  effort_saving: "Sells less work. Attacks the labor or complexity of the current way, not the time it takes.",
  identity: "Sells who you become or who you are. Addresses self-image — 'people like me' use this.",
  status: "Sells what owning this signals to others. Attaches the product to a position the audience wants to be seen in.",
  risk_reversal: "Sells the absence of risk. Attacks the fear blocking purchase — money-back, free returns, guarantee.",
  social_proof: "Sells momentum. Shows that people like the audience have already chosen this — counts, reviews, names.",
  novelty: "Sells the new. Attacks the curiosity gap — something the audience hasn't seen before in this category.",
  authority: "Sells expertise. Attaches credibility — expert-validated, science-backed, named-source endorsed.",
  cost_value: "Sells the dollar math. Shows what the audience saves or what they get for less than they expected.",
};

export function angleStrategyGuidance(id) {
  return ANGLE_STRATEGY_GUIDANCE[id] || ANGLE_STRATEGY_GUIDANCE.pain;
}

/**
 * Resolve which framework drives this angle's body generation.
 *
 * Priority:
 *   1. angle.body_framework  — explicit user-approved decision from the
 *      angle proposal step. This is load-bearing — the user reviewed and
 *      agreed to it before generation kicked off.
 *   2. frameworkForAwareness(angle.awareness_level) — derived fallback
 *      for legacy angles or cases where Blot didn't pick one.
 *
 * Defaults to PAS as the universal safety net.
 */
export function frameworkForAngle(angle) {
  if (angle?.body_framework && FRAMEWORKS[angle.body_framework]) {
    const f = FRAMEWORKS[angle.body_framework];
    // v1 only has PAS fully defined. If the angle picked one of the stubs
    // (BAB/AIDA/etc.), fall back to PAS so generation still works. v2 will
    // honor every framework id.
    if (f.slots && f.slots.length > 0) return f;
  }
  return frameworkForAwareness(angle?.awareness_level);
}

/**
 * Pick the framework for an angle based ONLY on awareness_level.
 * Falls back to PAS for any unknown or missing awareness — PAS is the
 * safest default because it works on any audience (just less optimal
 * than the matched framework on warm audiences).
 *
 * In v1 every awareness routes to PAS until the other frameworks ship.
 * Kept exported for backward compat and for use by frameworkForAngle as
 * the fallback path.
 */
export function frameworkForAwareness(awarenessLevel) {
  // TODO(slot-arch v2): swap these to BAB/PROOF_REVERSAL/OFFER_URGENCY
  // once those slot lists are filled in and the prompt few-shots exist.
  switch (awarenessLevel) {
    case "unaware":
    case "problem_aware":
    case "solution_aware":
    case "product_aware":
    case "most_aware":
    default:
      return PAS;
  }
}

/**
 * Lookup a framework by id with PAS fallback. Used by runBatch when the
 * generator stores a `framework` id on the cohort row and downstream
 * consumers (validator, regen) need to recover the slot list.
 */
export function getFramework(frameworkId) {
  return FRAMEWORKS[frameworkId] || PAS;
}

/**
 * Slot names a given framework expects, in order. Used by the schema's
 * primary_text_breakdown to validate slot count + names.
 */
export function slotNamesFor(framework) {
  return (framework?.slots || []).map((s) => s.name);
}
