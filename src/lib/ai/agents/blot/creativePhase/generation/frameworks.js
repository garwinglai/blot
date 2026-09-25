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
 *   unaware       → HPPA (cold audience needs a scroll-stopping hook first)
 *   problem_aware → HPPA
 *   solution_aware → BAB (shopping, needs transformation)
 *   product_aware → PROOF_REVERSAL (knows you, needs proof + risk reversal)
 *   most_aware    → OFFER_URGENCY (ready to buy, needs reason now)
 *
 * That mapping is now LIVE. It was documentation for a long time and nothing else:
 * BAB, PROOF_REVERSAL and OFFER_URGENCY shipped with `slots: []` and
 * frameworkForAwareness routed all five stages to HPPA behind a TODO. A campaign could
 * agree an awareness stage, store it, print it on the brief and hand it to the art
 * director, and the WORDS in the ad came out identical either way — a decision that
 * looked made and changed nothing.
 *
 * HPPA (Hook-Payoff-Proof-Ask) remains the default and covers the top two rungs. It
 * replaced PAS, which produced accurate but *soft* openers (its first slot was "name
 * the pain in review language" — relatable, not arresting) and ~300-char bodies with no
 * real value beat. HPPA's first slot is a named-move HOOK built to stop the scroll in
 * two seconds and its second is an explicit PAYOFF (the result, not a feature). PAS is
 * kept in the registry for historical data and the bridge tests, and is never
 * auto-selected.
 *
 * ⚠️ EVERY FRAMEWORK'S FIRST SLOT IS NAMED "HOOK", AND CHANGING THAT BREAKS TWO THINGS.
 * renderHookMoves only emits the hook-moves block for a framework with a slot by that
 * name, and singleAdSchema's HOOK_WARN_MAX length check only fires on one. Meta cutting
 * the primary text at ~125 characters is physics rather than a framework preference, so
 * every rung needs its scroll-stopper sized for it. Slots 2-4 are where the frameworks
 * actually diverge.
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
 * Hook moves — the named techniques the HOOK slot must pick exactly one of.
 * Each leads with the charged idea in the first few words. Exported so the
 * prompt can list them and (later) a validator can check the chosen move.
 *
 * The whole point: a scroll-stopper has to land in ~2 seconds, which is the
 * first 5-7 words a thumb-stopping reader actually takes in. A "name the pain
 * in review language" opener is accurate and relatable but slow — the punch
 * arrives at the end of the sentence. These moves front-load the punch.
 */
// Examples below are drawn from a SPREAD of unrelated categories (shoe,
// mattress, coffee, skincare, fintech) on purpose: a single category here
// is a contamination bug — when the example's subject matches the brand, the
// model copies the line verbatim instead of the technique (an early pee-pad
// brand's hooks came out as the pee-pad example lines word-for-word). Spread
// + the "these are unrelated" note in renderHookMoves keeps them illustrative.
export const HOOK_MOVES = [
  { name: "CONTRAST", how: "Two things they think can't coexist, then deny it. (running shoe) \"Cushioned or fast. This one's both.\"" },
  { name: "INDICTMENT", how: "Call out the broken status quo. (mattress) \"Most mattresses are sold by people who never sleep past the showroom.\"" },
  { name: "NUMBER", how: "Lead with a surprising figure. (coffee) \"Your café run is $1,900 a year.\" (cite the number)" },
  { name: "QUESTION", how: "A question that itches, not rhetorical. (skincare) \"Why does your moisturizer quit by noon?\"" },
  { name: "CONFESSION", how: "Name the quiet ritual they secretly do. (budgeting app) \"You check your balance, then close the app fast. Every time.\"" },
];

/**
 * Hook-Payoff-Proof-Ask — the v1 production framework.
 *
 * Four slots, each a tight beat:
 *   1. HOOK   — stop the scroll in 2s; charged idea in the first 5-7 words,
 *               using one named HOOK_MOVE. No windup, no scene-setting.
 *   2. PAYOFF — what CHANGES for them (the result/after-state), not a feature.
 *   3. PROOF  — the feature/mechanism cashed into WHY the payoff is real;
 *               fold in speed or ease when true. Requires citation.
 *   4. ASK    — one low-friction next step; carry the guarantee/risk-reversal.
 *
 * Maps onto Hormozi's Value Equation: PAYOFF = Dream Outcome, PROOF = Perceived
 * Likelihood (+ Time Delay / Effort levers), ASK = Effort reduction + risk
 * reversal. HOOK is the callout (the "who"). HOOK + PAYOFF are sized to both
 * land inside Meta's first ~125 chars (the "...See more" cut), so the scroll-
 * stopper AND the promise show above the fold; PROOF + ASK are the reward for
 * expanding.
 */
export const HPPA = {
  id: "HPPA",
  name: "Hook-Payoff-Proof-Ask",
  description: "Universal v1 framework. Scroll-stopping hook, then the result they get, then proof it's real, then a low-friction ask.",
  slots: [
    {
      name: "HOOK",
      purpose:
        "Stop the scroll in under 2 seconds. Put the charged idea in the FIRST 5-7 words — no windup, no scene-setting. Pick exactly ONE move and lead with it: CONTRAST, INDICTMENT, NUMBER, QUESTION, or CONFESSION (see the Hook moves list). Often a fragment, not a full sentence. Keep it under 40 chars. BANNED: scene-setting openers (\"You spent hours getting your place right...\") and category leads (\"Stylish shoppers everywhere...\") — the punch must be at the START, not buried at the end. Only set source if the move is NUMBER and cites a real stat.",
      requires_citation: false,
      example: "You packed it with ice. Lukewarm by lunch.",
    },
    {
      name: "PAYOFF",
      purpose:
        "State what CHANGES for the reader — the result, the after-state — NOT a feature. The version of their life once the hook's tension is gone. Lead with the result. One short sentence, under 36 chars. Match the angle's strategy: pain / identity / status angles → the emotional payoff (the after-state they want to feel); cost_value / time_saving / effort_saving angles → the practical payoff (\"you stop rebuying it every month\", \"you get your evening back\").",
      requires_citation: false,
      example: "It's still cold at dinner.",
    },
    {
      name: "PROOF",
      purpose:
        "Make the payoff believable with ONE concrete proof point — not a list. Name the SINGLE most convincing specific (a number, a material, or the mechanism) and cash it into WHY the payoff is real (feature → so-what). A string of stacked adjectives (\"ultra-absorbent, leak-proof, machine-washable, reusable\") is NOT proof, it's a spec sheet — pick the one that matters and make the reader believe it. Fold in speed or ease only when that IS the proof. One sentence, under 26 chars. Cite the brand fact, product spec, or review that documents the claim.",
      requires_citation: true,
      example: "Double-wall vacuum steel holds the cold a full 24 hours.",
    },
    {
      name: "ASK",
      purpose:
        "One low-friction next step. If the brand offers a guarantee, free returns, or a trial, put it here — it kills purchase fear. Keep it short, under 19 chars.",
      requires_citation: false,
      example: "Try it 30 days, refund if it ever goes warm.",
    },
  ],
};

/**
 * Problem-Agitate-Mechanism-Stake.
 *
 * Retired as the default in v1 (HPPA replaced it) but kept in the registry for
 * historical cohort data and the bridge/schema tests. Four slots:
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
      example: "Your water's lukewarm by lunch even though you packed it with ice.",
    },
    {
      name: "AGITATE",
      purpose: "The consequence of leaving it unfixed. One short sentence. Should make the reader feel the cost of the status quo without exaggerating.",
      requires_citation: false,
      example: "So you skip it and grab a soda instead.",
    },
    {
      name: "MECHANISM",
      purpose: "HOW the product solves the problem. Name the specific feature or process (a number, material, time, or technology). Must cite the brand fact, product spec, or review that documents the mechanism.",
      requires_citation: true,
      example: "Double-wall vacuum steel keeps drinks cold for 24 hours.",
    },
    {
      name: "STAKE",
      purpose: "Low-friction next step. Mention the risk-reversal (free returns, money-back, trial) if the brand offers one. One short sentence.",
      requires_citation: false,
      example: "Try it 30 days — full refund if your water ever goes warm.",
    },
  ],
};

// ── Stubs for upcoming frameworks (v2 — fill out once PAS validates) ───
// Kept as exports with TODO so the registry shape is locked and downstream
// imports compile. Switch the awareness mapping over as each one ships.

/**
 * Before-After-Bridge — the SOLUTION-AWARE rung.
 *
 * This reader already knows solutions like yours exist. They are shopping, comparing,
 * and the thing they have not decided is whether the change is worth making. So the
 * argument is not "here is a problem you did not know you had" (they know) and not
 * "here is proof we are the best" (they are not that far along). It is the gap between
 * where they are and where they could be, with your product as the crossing.
 *
 * ⚠️ SLOT 1 IS STILL CALLED HOOK, IN EVERY FRAMEWORK, AND IT IS NOT COSMETIC. Two
 * pieces of machinery key on that exact string: renderHookMoves emits the hook-moves
 * block only for a framework that has a slot named HOOK, and the HOOK_WARN_MAX length
 * check in singleAdSchema only fires on one. Meta cutting the primary text at ~125
 * characters is physics, not a framework preference, so every rung needs its
 * scroll-stopper sized to survive it. What changes between frameworks is slots 2-4.
 */
export const BAB = {
  id: "BAB",
  name: "Before-After-Bridge",
  description: "Solution-aware audience. Paint the current state, the transformed state, then the product as the bridge.",
  slots: [
    {
      name: "HOOK",
      purpose:
        "Stop the scroll by naming the CURRENT STATE with uncomfortable precision — the reader is already shopping for a fix, so the win is showing you know exactly what they put up with. Pick ONE move and lead with it: CONTRAST, INDICTMENT, NUMBER, QUESTION, or CONFESSION (see the Hook moves list). Put the charged idea in the FIRST 5-7 words. Under ~60 chars, often a fragment. BANNED: naming the product here, and any \"tired of X?\" construction — it is the most-used opener on the platform and it reads as an ad instantly.",
      requires_citation: false,
      example: "Three tabs open, comparing the same four brands. Again.",
    },
    {
      name: "AFTER",
      purpose:
        "The transformed state, concrete and small enough to picture. NOT the product and NOT a feature — a specific moment in their life once this is settled. Solution-aware readers discount vague upside, so pick ONE scene over a list of benefits. Lead with the result. One sentence, under 36 chars.",
      requires_citation: false,
      example: "One box arrives, it fits, you stop thinking about it.",
    },
    {
      name: "BRIDGE",
      purpose:
        "How the product actually gets them from the first slot to the second — the MECHANISM, in plain words. This is the slot that separates you from the other tabs they have open, so name the specific thing you do differently rather than restating the outcome. Cite the spec, brand fact or review that documents it. One sentence, under 26 chars.",
      requires_citation: true,
      example: "We size it from your own measurements before it ships, so there is no guessing.",
    },
    {
      name: "ASK",
      purpose:
        "One low-friction next step, and for this reader the friction that matters is the fear of choosing wrong. If there is a guarantee, free returns, or a trial, this is where it goes. Under ~50 chars.",
      requires_citation: false,
      example: "Wrong fit? Send it back free.",
    },
  ],
};

export const AIDA = {
  id: "AIDA",
  name: "Attention-Interest-Desire-Action",
  description: "Generic high-funnel structure. Use sparingly — PAS and BAB hit harder for ecom.",
  slots: [], // TODO(slot-arch v2)
};

/**
 * Proof + Risk Reversal — the PRODUCT-AWARE rung.
 *
 * This reader knows YOU. They have seen the page, maybe the ad, and did not buy. So
 * every slot spent explaining what it is, is a slot spent telling them what they
 * already know — and re-explaining reads as not recognising them. What stopped them was
 * belief or risk, and those are the only two things worth arguing here.
 */
export const PROOF_REVERSAL = {
  id: "PROOF_REVERSAL",
  name: "Proof + Risk Reversal",
  description: "Product-aware audience. Lead with social proof, end with the guarantee.",
  slots: [
    {
      name: "HOOK",
      purpose:
        "Stop the scroll with the single most credible SPECIFIC you have — a number, a named result, a quantity. This reader already knows what the product is, so lead with evidence rather than description. Favour the NUMBER move (see the Hook moves list); it is the one that earns attention from someone who has already decided they are interested and not convinced. FIRST 5-7 words carry it. Under ~60 chars. Set source when you cite a real stat. BANNED: explaining what the product is, and superlatives with nothing behind them (\"the best\", \"loved by everyone\").",
      requires_citation: false,
      example: "11,000 people switched last year. Here is the part they mention.",
    },
    {
      name: "PROOF",
      purpose:
        "Cash the hook into ONE concrete piece of evidence and say what it means. A review, a named result, a test, a material fact — not a stack of adjectives, which is a spec sheet and not proof. Pick the single most convincing item and make the reader believe it. Cite the review, brand fact or product spec that documents it. One sentence, under 36 chars.",
      requires_citation: true,
      example: "Reviewers keep saying the same thing: it survived a winter outside.",
    },
    {
      name: "OBJECTION",
      purpose:
        "Name the reason THIS reader did not buy last time, and answer it in the same breath. They have already seen the offer and passed, so pretending there is no hesitation wastes the slot. Price, fit, switching cost, whether it works for someone like them — pick the ONE most likely and meet it head on. Never invent a complaint the brand has not seen. One sentence, under 26 chars.",
      requires_citation: false,
      example: "Yes, it costs more than the supermarket one. It also outlasts four of them.",
    },
    {
      name: "ASK",
      purpose:
        "Remove the remaining risk and ask. This reader's blocker is downside, not curiosity, so the guarantee, free return or trial IS the ask. Concrete terms beat reassuring adjectives. Under ~50 chars.",
      requires_citation: false,
      example: "60 nights. Send it back if it is not right.",
    },
  ],
};

/**
 * Offer + Urgency — the MOST-AWARE rung.
 *
 * This reader wants it. They are on your list, they have it in a cart, they have read
 * the reviews. Persuasion is finished, and continuing to persuade actively annoys them.
 * The only open question is why today rather than eventually.
 *
 * ⚠️ THE ONE FRAMEWORK THAT CAN FAIL BY HAVING NOTHING TO SAY. If no real offer and no
 * real deadline exist, this rung has no argument — and the correct behaviour is to fall
 * back to proof rather than to manufacture scarcity. A fake deadline is the single
 * fastest way to lose a warm buyer, and it is the thing this slot list must not invite.
 */
export const OFFER_URGENCY = {
  id: "OFFER_URGENCY",
  name: "Offer + Urgency",
  description: "Most-aware audience. Lead with the specific offer, stack value, justify acting now.",
  slots: [
    {
      name: "HOOK",
      purpose:
        "Lead with the actual TERMS, not with persuasion. This reader is already sold, so the fastest thing you can do is tell them exactly what they get. Concrete and specific in the FIRST 5-7 words. Under ~60 chars. ⚠️ If there is no real offer running, do NOT invent one and do NOT manufacture a deadline — lead with the single strongest proof point instead and let the rest of the ad carry it. A deadline that is not real is the fastest way to lose a warm buyer.",
      requires_citation: false,
      example: "Free shipping over $49. Ends Sunday.",
    },
    {
      name: "STACK",
      purpose:
        "What comes with it that they may not have counted. One or two concrete inclusions, in plain words — the extras that change the arithmetic of deciding now. Only real ones: an invented inclusion is a promise the fulfilment side has to keep. One sentence, under 36 chars.",
      requires_citation: true,
      example: "Includes the stand and the second filter, which are $30 on their own.",
    },
    {
      name: "REASON",
      purpose:
        "Why NOW, and it must be a true reason. A real end date, a real stock limit, a real seasonal window, or the honest cost of waiting (\"the price goes back up\", \"you miss this season\"). If none of those is true, say what they lose by continuing to think about it — that is still honest. NEVER a countdown you made up. One sentence, under 26 chars.",
      requires_citation: false,
      example: "This is the last run before the winter batch, which prices higher.",
    },
    {
      name: "ASK",
      purpose:
        "The shortest possible instruction. This reader needs a door, not an argument. Under ~40 chars.",
      requires_citation: false,
      example: "Grab it before Sunday.",
    },
  ],
};

export const FRAMEWORKS = {
  HPPA,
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
 *   number_anchor   — lead with a specific number ("24-hour cold")
 *   contradiction   — name what's expected then break it ("A bottle the sun can't warm")
 *   question        — a real user question, not rhetorical ("Why is your water warm by noon?")
 *   identity        — address the user's identity ("For people who hate warm water")
 *   counterintuitive — a claim that seems wrong but resolves ("Colder after 12 hours")
 *   benefit_specific — direct benefit + ONE specific qualifier (number/sense/time)
 *                      ("Still iced after a full workday"). Different from a hollow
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

// Example phrasings below are from unrelated products (illustrative only) —
// they teach the TECHNIQUE, not the subject. The generator writes for the
// actual product.
const HEADLINE_STRATEGY_GUIDANCE = {
  number_anchor: "Lead with a specific number (time, percentage, count, material). Example: '24-hour cold'.",
  contradiction: "Name what's expected, then break it. Example: 'A bottle the sun can't warm'.",
  question: "A real question your audience would search. Example: 'Why is your water warm by noon?' Not rhetorical.",
  identity: "Address the user's identity / situation. Example: 'For people who hate warm water'.",
  counterintuitive: "A claim that seems wrong but resolves once explained. Example: 'Colder after 12 hours, not warmer'.",
  benefit_specific: "Direct benefit + ONE specific qualifier (number/sense/time). Example: 'Still iced after a full workday'. Not 'Premium quality'.",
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
 *
 * ⚠️ GROUPED, because a flat list of fourteen is not a choice a person makes. The
 * buckets are the four an agency strategist actually thinks in, and they are what
 * the Creative Studio offers the user: they pick a bucket, Blot picks within it.
 * Nothing in the generation path reads the buckets — ANGLE_STRATEGIES stays the
 * flat authority, and the zod enum stays built from it.
 */
export const ANGLE_STRATEGIES = [
  "pain",
  "urgency",
  "time_saving",
  "effort_saving",
  "identity",
  "status",
  "novelty",
  "risk_reversal",
  "social_proof",
  "authority",
  // ⚠️ ADDED 2026-09-08. Belief correction is a workhorse of paid social and we had
  // no lever for it: risk_reversal is guarantee-specific and authority is about who
  // is speaking, so an ad whose whole job is "the thing you believe is wrong" had to
  // be filed as something it isn't.
  "objection",
  "cost_value",
  "offer",
  // ⚠️ ADDED 2026-09-08. `contrast` has existed as a LAYOUT technique in
  // angleDirection.js since the prompt rebuild, which meant Blot could stage a
  // comparison without ever having decided to argue one. This is the deciding half.
  "comparison",
  // ⚠️ ADDED 2026-09-23. There was no lever for "here is the thing that does the job".
  // `time_saving` and `effort_saving` both argue the PAYOFF — hours back, less work — and
  // a product whose whole pitch is its mechanism had to be filed as one of those, which
  // argues the result and never says what the product is. Live 2026-09-23 a set for an AI
  // that runs Meta ads shipped three ads and not one of them said so.
  "mechanism",
];

/**
 * ⚠️ RETIRED 2026-09-08, and still readable.
 *
 * `desire` was the null option. Read next to `identity` and `status` it says nothing
 * either of them does not say better, and a vague strategy is what a model reaches
 * for when it has nothing sharper — which is the exact failure ANGLE_STRATEGIES was
 * written to prevent (eight angles, one motivation, a test that teaches nothing).
 *
 * It is out of the offered list and out of the zod enum, so nothing can propose it
 * again. Its guidance stays in ANGLE_STRATEGY_GUIDANCE below, because cohorts
 * generated before today have `angle_strategy: "desire"` stored on them and a
 * retired id must still render its own meaning rather than silently falling back to
 * `pain`'s.
 */
export const RETIRED_ANGLE_STRATEGIES = ["desire"];

/**
 * AWARENESS — how much the reader already knows when the ad interrupts them.
 * Eugene Schwartz's five stages (Breakthrough Advertising, 1966), still the
 * framework performance buyers actually work from.
 *
 * This is a DIFFERENT axis from angle_strategy. Strategy is the lever you pull
 * (pain, identity, cost_value). Awareness is what the reader already knows, and
 * it decides whether that lever can even land: "25% off" is a strong offer lever
 * and completely wasted on someone who has never heard of the product.
 *
 * On Meta in 2026 this lives on the CREATIVE, not the audience. Broad targeting
 * plus Advantage+ means prospecting is effectively all cold and the algorithm
 * finds the buyer, so awareness is expressed by what the ad SAYS and how it
 * LOOKS — not by picking a segment. (Retargeting is the one real exception.)
 */
export const AWARENESS_STAGES = [
  "unaware",
  "problem_aware",
  "solution_aware",
  "product_aware",
  "most_aware",
];

export const AWARENESS_GUIDANCE = {
  unaware:
    "Doesn't know they have a problem. The ad's whole job is to name a feeling they haven't put words to. Sells nothing, teaches or entertains. Widest reach, cheapest clicks, slowest to convert.",
  problem_aware:
    "Feels the problem, doesn't know solutions exist. Lead with the problem in their own words; the product appears late as the relief.",
  solution_aware:
    "Knows solutions like this exist, doesn't know yours or why it's different. This is where comparison, demo and before/after do their work — the job is to prove YOUR version is the one.",
  product_aware:
    "Knows your product, hasn't bought. They have a specific objection: price, risk, whether it really works. Attack that objection directly with proof, guarantee, or specifics.",
  most_aware:
    "Ready, just needs a reason to act now. Offer, price, deadline, and a clear button. The shortest copy of any stage.",
};

/**
 * The KIND of on-image text treatment each stage wants.
 *
 * This used to describe how MUCH chrome to use, and bottomed out at "none" for
 * the cold stages — which produced ads with no words on them at all. That was a
 * mistake built on conflating two different things: a cold reader scrolls past
 * something that looks like a BRAND AD, not past something that has text. Native
 * creative is full of text; it just looks like a person wrote it rather than a
 * design team. A scrolling feed gives you well under a second, and the primary
 * text above the image is usually truncated to "... See more", so an image
 * carrying nothing is an image that says nothing.
 *
 * So essentially every ad carries words. What changes by stage is the TREATMENT,
 * and how much branded furniture (buttons, badge rows) comes with it.
 */
/**
 * ⚠️ NO STAGE ASKS FOR A DRAWN BUTTON ANY MORE — 2026-09-09, and this is a
 * COMPLIANCE line, not a taste one.
 *
 * Meta's Nonexistent Functionality policy prohibits ad images that depict
 * interactive elements which do not work: play buttons, close icons, checkboxes,
 * and a rounded pill reading "Start Free" that a finger lands on and nothing
 * happens. Two of these five stages used to ask for exactly that ("a button is
 * appropriate", "a real call-to-action button"), and the brief then told the model
 * to "draw it as a solid rounded pill". Every product-aware and most-aware ad we
 * shipped carried a dead button.
 *
 * ⚠️ AND THE PLATFORM ALREADY DRAWS THE REAL ONE. Meta renders the ad's actual
 * call-to-action beneath the picture from `call_to_action_type`, which is a
 * different field on a different object and is untouched by any of this. A drawn
 * pill was never the ask arriving — it was a second, fake copy of it.
 *
 * What takes the space is the line that removes the last objection: the trial
 * length, the card that is not required, the discount. It does the job the button
 * was pretending to do (make acting feel safe) and it is a fact rather than a
 * control. See `reassurance` in the art-director brief.
 */
export const AWARENESS_CHROME = {
  unaware:
    "must not look like a brand ad — but it still needs words. Reach for the human-looking treatments (handwritten annotation, text-message, caption bar). No badge row, no logo lockup.",
  problem_aware:
    "native over designed. A caption bar, a scrawled annotation, or a blunt stat lands harder than a banner here.",
  solution_aware:
    "this is where labels earn their place — you are differentiating, so split labels on a comparison, or callouts pointing at what makes yours different. A headline treatment works.",
  product_aware:
    "designed is fine now. Headline plus proof — a quote card, a stat, or callouts — and this is where a reassurance line earns its place, because they are close to buying and what stops them is risk.",
  most_aware:
    "loud and obviously an ad, which is correct at this stage. Offer, price or deadline set large, a price burst or solid banner, and the reassurance line set plainly beneath it.",
};

/**
 * How the words are SET on the image. A menu, deliberately — the sibling of the
 * register menu in the art-director brief.
 *
 * Exists because every ad was coming back with the same solid colour banner. One
 * treatment repeated across a cohort is not a test, and it makes a brand's whole
 * account look like a template. Real DR accounts mix these constantly.
 *
 * Ordered loosely native → designed, so the list does not read as a ranking with
 * the branded banner on top.
 */
export const OVERLAY_TREATMENTS = [
  "highlight blocks - each line of the headline sits on its own short colour block, blocks sized "
  + "to their line so they stagger. Sits over the photo, never full width",
  "floating plate - a rounded panel holding the text, inset from every edge and offset to one "
  + "side, with the photo visible all around it",
  "bare type on negative space - no plate or bar at all, the words set straight onto an empty "
  + "area of the photo (a wall, a floor, the sky). Needs a shot with room built in for it",
  "handwritten annotation - marker-style scrawl with a hand-drawn circle or arrow pointing at "
  + "the thing that matters. Reads like a person marked up a photo",
  "text-message / chat bubble - the line set as a phone message overlaid on the shot",
  "caption bar - subtitle-style strip low in the frame, like a captioned video still",
  /**
   * ⚠️ NO EXAMPLE FIGURE HERE, AND THAT IS THE WHOLE EDIT. This entry used to read
   * "set enormous ($200 A YEAR, 3.4x, 14 DAYS)". An image-prompt brief does not have
   * examples — it has content, and a model handed three concrete numbers renders one
   * of them or something adjacent. Live 2026-09-23 a Blot ad's scene came back
   * carrying "3.1x" and was stripped for it; the advertiser has never had a 3.1x.
   *
   * Same family as [[feedback_image_prompts_positive_and_short]]: a number printed
   * anywhere near a render request gets drawn. The shape is describable without one,
   * and the figures that may actually appear are named in the brief from the
   * advertiser's own facts — see availableFigures in buildArtDirectorPrompt.
   */
  "blunt stat - one of the advertiser's own figures carrying the whole argument, set enormous, with the words around it small enough that the number is read first",
  "split labels - a short tag on each side of a comparison or before/after (THE OLD WAY / THE NEW WAY)",
  "callout labels - small pills or tags with thin arrows pointing at specific features",
  // ⚠️ NOT a sticker. This slot used to be "sticker headline — chunky outlined display
  // type sitting over the photo", which is a meme and short-form-video convention, not
  // an advertising one. Dogfooded 2026-08-11: it produced a white outlined cartoon
  // headline floating over an otherwise credible ad and made the whole thing read as
  // amateur. The two treatments below are what actually carries a headline in
  // performing paid social, and both solve the same problem the sticker was reaching
  // for (type legible over a photo with no hard bar).
  "gradient scrim - the words set clean over a soft dark-to-transparent wash at the top or "
  + "bottom of the photo, so the type reads at full contrast with no visible bar. The default "
  + "for a headline over photography",
  "colour field split - a flat panel of brand colour taking one side or the top third and "
  + "holding the type, the photo or interface filling the rest. Hard edge between them, no "
  + "overlap. Reads as designed rather than stamped on",
  "quote card - a customer line in quotation marks on a clean card, stars if the review is real",
  "corner tag - a small editorial tab in one corner, the rest of the frame left alone",
  "solid banner - full-width colour bar holding the headline, top or bottom of the frame",
  "price burst - offer or discount set large in a burst or badge, unmistakably a promotion",
];

/**
 * WHERE the treatment sits. A separate axis from what it looks like, and the one
 * that was missing entirely: the menu above described styles, so the model kept
 * reaching for the shapes whose placement was obvious — full-width bars — and
 * every ad came out as a bar at the top.
 *
 * Geometry is most of what made a set feel varied: partial vs full width,
 * staggered vs aligned, touching the edge vs floating free.
 */
/**
 * How the frame is divided between the picture and the type.
 *
 * ⚠️ THERE WAS NO VOCABULARY FOR THIS AT ALL. The art director had ~18 shot registers
 * (WHAT is depicted) and the Reels safe-band rule, and nothing whatsoever about how the
 * frame is laid out — so composition was improvised per ad. Live 2026-09-23, a two-ad set
 * came back with one flat violet field carrying nothing but a headline, and one that had
 * invented a left/right split on its own. Neither a top-and-bottom split nor a banner had
 * ever appeared, because nothing had ever offered one.
 *
 * ⚠️ AND EVERY OPTION HAS A PICTURE IN IT. That is the point, not an accident: with no
 * "type on a plain field" entry in the list, a text-only ad is not something the model can
 * choose. Owner call 2026-09-23 — every ad carries a made thing, not just words on colour.
 * The rule is enforced by the shape of the menu rather than by a sentence asking for it,
 * which is the only version of this that has ever held.
 */
export const FRAME_DIVISIONS = [
  "top half the picture, bottom half a flat band of brand colour holding the type",
  "a band of brand colour across the top holds the type, the picture fills the rest of the frame",
  "full bleed — one picture fills the whole frame, the type set over it where the shot leaves room",
  "vertical split — one half the picture, the other half a flat field holding the type",
  "the picture sits large and centred on a flat ground, with type above it and below it",
  "the picture bleeds off three edges and the type sits in the margin it leaves",
];

/**
 * Which division this ad starts from, rotated by position — the same device as the shot
 * register, for the same reason: left free, a set converges on one arrangement.
 * A STARTING POINT, not a lock.
 */
export const divisionForAdIndex = (adIndex) =>
  FRAME_DIVISIONS[(Number.isInteger(adIndex) ? Math.abs(adIndex) : 0) % FRAME_DIVISIONS.length];

export const OVERLAY_PLACEMENTS = [
  "anchored to the top edge, full width",
  "anchored to the bottom edge, full width",
  "floating in the upper third, inset from the edges, partial width",
  "floating low over the product, partial width",
  "hugging one corner, small",
  "running up one side, vertical",
  "centred over the subject, large enough to overlap it",
  "tucked into an empty area of the shot so nothing important is covered",
];

const ANGLE_STRATEGY_GUIDANCE = {
  pain: "Attacks a specific painful moment or recurring frustration. Puts language on something the audience feels but hasn't named.",
  urgency: "Sells the cost of waiting. The problem is happening RIGHT NOW and every day without the product has a real price — distinct from pain (the frustration itself) because the lever is time pressure, not the feeling. Only valid when the now-cost is real; never manufacture fake scarcity or countdowns.",
  time_saving: "Sells hours back. Quantifies the time the audience gets back per week/month/year.",
  effort_saving: "Sells less work. Attacks the labor or complexity of the current way, not the time it takes.",
  identity: "Sells who you become or who you are. Addresses self-image — 'people like me' use this.",
  status: "Sells what owning this signals to others. Attaches the product to a position the audience wants to be seen in.",
  risk_reversal: "Sells the absence of risk. Attacks the fear blocking purchase — money-back, free returns, guarantee.",
  social_proof: "Sells momentum. Shows that people like the audience have already chosen this — counts, reviews, names. Only valid when REAL reviews or sales data exist; never use on a brand with no reviews.",
  novelty: "Sells the new. Attacks the curiosity gap — something the audience hasn't seen before in this category.",
  authority: "Sells expertise. Attaches credibility — expert-validated, science-backed, named-source endorsed.",
  objection: "Corrects a belief that is stopping the purchase. Names the thing the audience assumes about this category and shows why it is wrong for THIS product ('you think it needs replacing every month — it doesn't'). Distinct from risk_reversal, which removes fear with a guarantee: this removes fear by correcting a fact. The belief must be one buyers really hold — take it from reviews, objections the owner reports, or the category's common wisdom, never invented so it can be knocked down.",
  comparison: "Sells the switch. Puts this product against the specific alternative the audience uses now — a competing product, the DIY way, or doing nothing — and shows what changes. Name the alternative honestly and compare on something real and checkable; never disparage a named competitor or claim a superiority the brand facts do not support.",
  cost_value: "Sells the dollar value. Shows what the audience saves or what they get for less than they expected.",
  mechanism: "Sells how it works. Names the thing that does the job and what it does, plainly enough that a stranger could repeat it — the machine, the method, the material, the ingredient. Distinct from time_saving and effort_saving, which argue the payoff: this argues the apparatus, and lets the reader draw the payoff themselves. Only valid for a mechanism the product really has; never dress a manual process as an automatic one.",
  offer: "Sells the deal itself — a discount, free shipping, bundle, or limited-time promotion as the reason to act now. Only valid when a REAL offer exists in the brand context or the conversation; never invent a promotion.",
  // ⚠️ RETIRED — kept so stored cohorts still render their own meaning. See
  // RETIRED_ANGLE_STRATEGIES.
  desire: "Ignites aspiration. Shows what life looks like once this is solved — the version of themselves or their world they want.",
};

export function angleStrategyGuidance(id) {
  return ANGLE_STRATEGY_GUIDANCE[id] || ANGLE_STRATEGY_GUIDANCE.pain;
}

/**
 * The levers with what each one MEANS, for a step that has to choose between them.
 *
 * ⚠️ WITHOUT THIS, ANGLE_STRATEGIES IS FOURTEEN BARE TOKENS. The campaign chat's angles
 * step shipped handing the model the zod enum and nothing else, so the only thing
 * deciding which lever an ad pulled was how self-evident its NAME was — and every set
 * came back pain, urgency, social_proof, dogfood after dogfood. The guidance existed the
 * whole time and was rendered only inside generation, which reads an angle already
 * chosen. Retired ids are left out on purpose: they must still READ (a stored cohort
 * carries one) and must never be OFFERED.
 */
export function renderAngleStrategyMenu() {
  return ANGLE_STRATEGIES.map((id) => `- ${id}: ${ANGLE_STRATEGY_GUIDANCE[id]}`).join("\n");
}

/**
 * Resolve which framework drives this angle's body generation.
 *
 * Priority:
 *   1. angle.body_framework — honored ONLY when it's a fully-defined, non-
 *      default framework (i.e. not PAS, the retired default). This keeps the
 *      door open for v2 frameworks (BAB/etc.) without letting a legacy "PAS"
 *      pick override the v1 HPPA default.
 *   2. frameworkForAwareness(angle.awareness_level) — the HPPA default.
 *
 * Defaults to HPPA as the universal safety net.
 */
export function frameworkForAngle(angle) {
  const picked = angle?.body_framework;
  // Honor an explicit pick only if it's defined, has slots, and isn't the
  // retired PAS default. Everything else (PAS, the empty stubs, or no pick)
  // routes to the awareness default, which is HPPA in v1.
  if (picked && picked !== "PAS" && FRAMEWORKS[picked]?.slots?.length > 0) {
    return FRAMEWORKS[picked];
  }
  return frameworkForAwareness(angle?.awareness);
}

/**
 * Pick the framework for an angle from its awareness stage.
 *
 * ## ⚠️ THIS USED TO RETURN HPPA FOR ALL FIVE STAGES, AND THAT MADE THE STAGE DECORATIVE
 *
 * The map at the top of this file has described this ladder since v1, and the code
 * under it routed every stage to HPPA behind a `TODO(slot-arch v2)` because BAB,
 * PROOF_REVERSAL and OFFER_URGENCY shipped with `slots: []`. So a campaign could agree
 * an awareness stage, store it, render it in the brief, pass it to the art director —
 * and the words in the ad were identical either way. The strategy decided a thing that
 * changed nothing, which is worse than not deciding it, because it looks decided.
 *
 * The slot lists exist now, so the ladder is real:
 *
 *   unaware        → HPPA           they do not know the problem: stop them, then teach
 *   problem_aware  → HPPA           they feel it, have not gone looking: same shape
 *   solution_aware → BAB            shopping and comparing: show the gap and the crossing
 *   product_aware  → PROOF_REVERSAL they know you and passed: belief and risk, nothing else
 *   most_aware     → OFFER_URGENCY  already sold: terms and a true reason to act today
 *
 * HPPA covers the top two on purpose rather than by omission. An unaware and a
 * problem-aware reader both need the scroll stopped before anything else can happen;
 * what differs between them is the CONTENT of the hook, which the angle supplies, not
 * the SHAPE of the argument.
 *
 * Still the universal safety net: anything unrecognised routes to HPPA.
 */
export function frameworkForAwareness(awarenessLevel) {
  switch (awarenessLevel) {
    case "solution_aware":
      return BAB;
    case "product_aware":
      return PROOF_REVERSAL;
    case "most_aware":
      return OFFER_URGENCY;
    case "unaware":
    case "problem_aware":
    default:
      return HPPA;
  }
}

