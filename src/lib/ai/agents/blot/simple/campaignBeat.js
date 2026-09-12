/**
 * campaignBeat — which ONE decision this turn is on.
 *
 * ## The problem this exists for
 *
 * Blot asks two and three questions at once, buried in prose. The rule against it
 * already exists (voice.js, "Advance ONE beat, then hand back") and is about 200
 * tokens. It loses, because PLANNING_BLOCK is ~6,000 tokens of which roughly twenty
 * bullets each carry their own imperative to ASK something — tax, language, product,
 * budget, lead destination, geo, offer, pixel mapping, margin, AOV, price, product
 * image, whether a real person may appear, angles, format, pictures, on-image text,
 * reference fidelity. Each says "ask once" in isolation and nothing sequences them
 * against each other. When three of those conditions are live on one turn, Blot does
 * exactly what it was told and asks all three.
 *
 * A rule cannot fix that; only removing the competition can. This is the first half
 * of doing so: derive where the conversation actually IS, and put one short block at
 * the tail naming the single open decision.
 *
 * ## ✅ THE SECOND HALF IS DONE (2026-09-11): the manual is scoped to the beat
 *
 * It waited on the beat LIST settling, and it has — GOAL and DIAGNOSIS were the last
 * rungs added. `PLANNING_BEAT_SECTIONS` in planningBlocks.js now ships only the
 * sections the live beat needs, so the manual is 6,580 tokens whole and 372 to 3,649
 * per beat. The goal beat gets no budget manual at all, which is what stops it
 * recommending a number nobody asked for; the pictures beat gets no geo manual.
 *
 * ⚠️ SO THE TAIL BLOCK NO LONGER WINS ONLY BY BEING LAST. It and the manual now name
 * the same open decision, which is the whole point — a block that had to out-shout
 * 6,000 tokens of competing imperatives was never a reliable mechanism.
 *
 * ⚠️ ADDING A BEAT MEANS ADDING IT TO PLANNING_BEAT_SECTIONS. A test asserts every
 * value of BEATS has an entry and every section is reachable from one, so forgetting
 * fails the build rather than silently shipping the whole manual again.
 *
 * ## The ladder is real state, not a new machine
 *
 * ⚠️ THERE IS NO `working_draft` IN THIS FLOW. computeBlotState still reads one and
 * `hasWorkingDraft` is false for the entire modern build path — verified against a
 * live build 2026-09-09, whose conversation metadata held only: mode, build_method,
 * economics_pin, active_plan_id, strategist_cache, active_product_id,
 * approved_ad_scenes, active_page_audit_id. So the beat is derived from THOSE, which
 * are written by the tools that actually run. No schema change and nothing new to
 * keep in sync: if the pin is there, the budget was priced, because the only thing
 * that writes it is the tool that prices it.
 *
 * ## Advisory, never a gate
 *
 * The block says what the server can see from what is saved, and says out loud that
 * the conversation wins if it has moved on. That matters for a real case: an
 * upper-funnel campaign has no cost-per-sale projection, so no economics pin is ever
 * written and the ladder would otherwise sit on `budget` forever. Same standing rule
 * as everywhere else in this repo — no hard blocks.
 */

import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { diagnosisSettled, diagnosisHeldTooLong, diagnosisWasAgreed } from "@/lib/ads/business/campaignDiagnosis";

export const BEATS = Object.freeze({
  CREATIVE: "creative",
  PRODUCT: "product",
  GOAL: "goal",
  BUDGET: "budget",
  DIAGNOSIS: "diagnosis",
  OFFER: "offer",
  ANGLES: "angles",
  PICTURES: "pictures",
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/**
 * Has anyone actually asked for a campaign in this conversation?
 *
 * ## ⚠️ THE LADDER USED TO ASSUME THE ANSWER WAS YES, AND IT WAS WRONG BY DEFAULT
 *
 * Every rung below sequences a CAMPAIGN BUILD. None of them had an entry condition:
 * the ladder started at PRODUCT, and one `@`-mention set `active_product_id`, which
 * put the conversation on BUDGET from the second turn onward. An `@`-mention is not a
 * request for a campaign. It is how you point at a thing.
 *
 * Live 2026-09-11, a six-turn conversation in which the owner never once asked for a
 * campaign: "Generate an ad for @Switch" opened the picture gate correctly, the owner
 * replied "you make the call", and the BUDGET rung answered with a $149.70 break-even
 * and a projected cost per sale. Two turns later "create an ad for @Switch" hit the
 * DIAGNOSIS rung and came back with a landing page audit and "do not start any ads
 * until this is fixed". The owner asked for a picture twice and got a media plan.
 *
 * [ONE PICTURE, OR A CAMPAIGN] in planningBlocks.js says exactly the right thing about
 * this and it lost every turn, because it lives in the SYSTEM PROMPT and the beat block
 * is stapled to the user's message under "trust it over anything said earlier in this
 * chat" (see toMessages). Two blocks, one prompt, opposite orders, and the campaign one
 * positioned to win. So the fix is not another rule — it is giving the ladder the same
 * fact the block forks on, so the two can no longer disagree.
 *
 * ## ⚠️ FACTS ONLY. NEVER classifyMode's VERDICT.
 *
 * buildSimplePrompt already documents why `mode` cannot feed this fork: it is a GUESS
 * about the current turn, so a misread hands Blot the campaign manual — which is the
 * failure being fixed, not a fix for it. The evidence is in the transcript above. On
 * the "you make the call" turn the classifier said `plan`, so any intent derived from
 * it would have latched there and produced the same break-even answer.
 *
 * Every signal below is an ARTIFACT — something that exists because an owner clicked,
 * approved, or built:
 *   - build_method (asked_at or choice): the "who builds this campaign?" card. Its
 *     trigger runs INSTEAD of runBlot and persists `asked_at` before handing back, so
 *     by the time a beat is ever resolved the card has already been put up. This is the
 *     signal that covers a genuine "create a campaign for @X" on its very first turn.
 *   - a plan, or a live campaign in context: a campaign that already exists.
 *   - approved/drafted ad scenes: propose_ad_scenes only runs on the campaign path.
 *
 * @param {Object} s
 * @param {Object|null} [s.conversation] the conversation row (metadata read only)
 * @param {string|null} [s.activePlanId]
 * @param {boolean} [s.hasCampaignContext]
 * @param {Array} [s.adScenes] readApprovedScenes(conversation)
 * @returns {boolean}
 */
export function resolveCampaignIntent({
  conversation = null,
  activePlanId = null,
  hasCampaignContext = false,
  adScenes = [],
} = {}) {
  if (activePlanId || hasCampaignContext) return true;
  if (Array.isArray(adScenes) && adScenes.length > 0) return true;
  const buildMethod = conversation?.metadata?.build_method || null;
  return Boolean(buildMethod?.asked_at || buildMethod?.choice);
}

/**
 * @param {Object} s
 * ⚠️ THERE IS NO `mode` PARAMETER, AND THAT IS LOAD-BEARING. It used to take one and
 * read it on the first rung. The header above says why it must not: mode is
 * classifyMode's guess about a single message, so a misread skipped the whole ladder.
 * Removed rather than left unread, so nothing can quietly start consulting it again.
 * @param {boolean} [s.hasCampaignContext]  a live campaign is in scope
 * @param {string|null} [s.activeProductId] conversation.metadata.active_product_id
 * @param {Object|null} [s.economicsPin]    conversation.metadata.economics_pin, SCOPED
 *   to the active product by the caller (runBlot does this inline — an unscoped pin
 *   from a different product would skip both BUDGET and DIAGNOSIS).
 * @param {Object|null} [s.diagnosis]       readCampaignDiagnosis(conversation, {productId})
 * @param {number} [s.userTurnCount]        countUserTurns(history), for the bounded hold
 * @param {Array} [s.adScenes]              readApprovedScenes(conversation)
 * @param {string|null} [s.activePlanId]
 * @param {boolean} [s.anglesSettled]       has the owner agreed the angle set? Read off
 *   the strategy document's `angles` field. Without it this rung has no terminal
 *   artifact and the conversation circles back to the angles forever.
 * @param {boolean} [s.goalSettled]         has the OWNER settled what this campaign is for?
 *   Read off the strategy document's `objective` field, never off the economics pin —
 *   the pin is written by the budget tool, so gating the budget on it would be circular.
 * @param {boolean} [s.campaignIntent]      resolveCampaignIntent(...) — has anyone
 *   actually asked for a campaign? Every rung below PRODUCT sequences a campaign
 *   build, so none of them may open until this is true.
 * @returns {string|null} one of BEATS, or null when there is no beat to name
 */
export function resolveCampaignBeat({
  hasCampaignContext = false,
  activeProductId = null,
  economicsPin = null,
  diagnosis = null,
  userTurnCount = null,
  adScenes = [],
  activePlanId = null,
  campaignIntent = false,
  goalSettled = false,
  anglesSettled = false,
  /** The owner has named a daily number and it is on the strategy document. */
  budgetNamed = false,
  /** The offer question has an answer on record — including "full price, no offer". */
  offerSettled = false,
} = {}) {
  /**
   * ⚠️ THE CAMPAIGN, NOT THE LABEL. This line read `mode === "analyze"` as well,
   * which is the one thing this file's header forbids in capitals: FACTS ONLY,
   * NEVER classifyMode's VERDICT. A guess about one message was the FIRST rung of
   * the ladder, so a single misread word skipped every rung below it.
   *
   * ⚠️ AND THE DAMAGE WAS SUBTRACTION, NOT SUBSTITUTION, WHICH IS WHY IT WAS HARD
   * TO SEE. MANAGING deliberately renders no guidance (see BEAT_GUIDANCE — it is
   * the one beat with no entry) and prices at BASE. So a misread did not hand Blot
   * the wrong instructions. It REMOVED the right ones: the beat block is the only
   * thing that names the single open decision against ~6,000 tokens of planning
   * guidance that each ask for something different, and this returned before the
   * scenes rung could say PICTURES.
   *
   * Live 2026-09-11: two approved ad scenes on file, one shot still to draft, the
   * owner answering a question about those pictures with "yes". The ladder owed
   * them PICTURES. It returned MANAGING, so the turn ran on Opus at max effort
   * with no beat at all and spent 30,262 output tokens over 488 seconds to come
   * back with another question. `hasCampaignContext` is the same evidence the
   * prompt and every campaign tool already require, so the four now agree.
   */
  if (hasCampaignContext) return BEATS.MANAGING;
  if (activePlanId) return BEATS.REVIEW;

  // Scenes outrank the earlier rungs: once a shot exists the conversation is past
  // product and budget whatever those fields say, and a half-approved set is the
  // picture beat even though some ads already have their go.
  const scenes = Array.isArray(adScenes) ? adScenes : [];
  if (scenes.length > 0) {
    return scenes.every((s) => s?.approved_at) ? BEATS.BUILD : BEATS.PICTURES;
  }

  /**
   * ⚠️ THE ENTRY CONDITION FOR THE WHOLE CAMPAIGN LADDER. See resolveCampaignIntent
   * for the six-turn transcript this exists for.
   *
   * With a product anchored, the open decision is the PICTURE — that is the job the
   * owner actually named. Without one there is no decision the saved state can see,
   * so say nothing: a null beat renders no block at all, which is the right answer
   * for "what's a good hook for a fitness brand" and every other question that is
   * neither a campaign nor an ad.
   *
   * ⚠️ AND NOT BEATS.PRODUCT, which used to be the floor here. Its guidance reads
   * "the ONE open question is which product this CAMPAIGN is for" — a campaign
   * assumption dressed as a product question, put to someone who never mentioned one.
   */
  if (!campaignIntent) return activeProductId ? BEATS.CREATIVE : null;

  if (!activeProductId) return BEATS.PRODUCT;

  /**
   * ⚠️ THE GOAL COMES BEFORE THE MONEY, AND IT USED TO NOT EXIST AT ALL.
   *
   * Every number in this product is priced FOR an objective: break-even is against a
   * purchase or a lead, the learning floor is fifty of THAT event a week, the projection
   * is a cost per THAT result. `consult_budget_assessment` defaults to SALES when nobody
   * passes one, so the first "go ahead and build it" priced a purchase campaign nobody
   * had asked for.
   *
   * Live 2026-09-11: four turns, three budget numbers and four cost-per-sale figures were
   * quoted before the owner typed "yes leads campaign" — at which point every one of them
   * had been for the wrong campaign. The owner asked for exactly this rung afterwards.
   *
   * ⚠️ SETTLED ON THE STRATEGY DOCUMENT, NOT THE PIN. The pin's objective is written BY
   * the budget tool, so gating the budget on it would be circular — the rung could only
   * close by doing the thing it is meant to come before.
   */
  /**
   * ## ⚠️ THE MONEY COMES FIRST NOW, AND IT USED TO COME SECOND FOR A REASON THAT WAS
   * ONLY HALF RIGHT
   *
   * The old order was goal then budget, because every FIGURE is priced for an objective.
   * That is true of the pricing and false of the NUMBER. The owner's daily spend is a
   * plain fact they already know, and it decides which objectives are even reachable: at
   * $50/day a sales campaign cannot get near the ~50 purchases a week Meta needs to
   * learn, so recommending Sales to someone spending $50 is advice that cannot work.
   *
   * Live 2026-09-12, twice. First run: Sales recommended, owner replied "i wanted to run
   * $50/day so i think leads is best" — they were right and they had to say it. Second
   * run: the owner typed "$50/day", nothing could store it (the budget field is written
   * by the budget tool, and that tool required an objective), and four turns later Blot
   * asked what they were comfortable spending per day.
   *
   * So the rung splits in two and only the second half needs an objective:
   *   BUDGET  — ask the number. Recorded by consult_budget_assessment with NO objective,
   *             which prices nothing. This rung.
   *   GOAL    — recommend the objective, sized to that number.
   *   then    — the same tool again WITH the objective, which writes the pin.
   *
   * ⚠️ THE PIN STAYS THE DIAGNOSIS'S ENTRY CONDITION, not this rung's. Gating here on
   * the pin is what made the order circular: the pin is written by the pricing, the
   * pricing needs the objective, and the objective was meant to come after the money.
   */
  if (!budgetNamed) return BEATS.BUDGET;

  if (!goalSettled) return BEATS.GOAL;

  /**
   * The pricing half. The number is on record and the objective is settled, so the pin
   * is the one thing still missing before a diagnosis has anything to say.
   */
  if (!economicsPin) return BEATS.BUDGET;

  /**
   * ⚠️ THE PIN IS THE ENTRY CONDITION, NOT THE ESCAPE HATCH — and that ordering is
   * the whole reason this rung is safe.
   *
   * Placing the diagnosis BEFORE the budget was the obvious design and it is wrong
   * three ways. The offer decision needs break-even, and break-even needs margin
   * (PLANNING_BLOCK is explicit: an offer costs margin and margin sets break-even).
   * The single sharpest sentence available to a media buyer is the money line, and it
   * does not exist before the pin. And a rung that opens before the budget can swallow
   * the budget conversation whole, which is exactly the failure the beat machine was
   * built to stop.
   *
   * Gating on the pin closes all three at once: this rung cannot open until the money
   * is priced, so it has something to say the moment it speaks.
   *
   * ACCEPTED HOLE, NAMED NOT PATCHED: upper-funnel campaigns (Traffic / Awareness /
   * Engagement) have no cost-per-sale projection, so no pin is ever written and they
   * never reach this rung. That is the identical hole BUDGET already has, it is
   * documented in this file's header, and inventing a release for it here would mean
   * two different ideas of "the budget is settled" living in one function.
   */
  if (!diagnosisSettled(diagnosis) && !diagnosisHeldTooLong(diagnosis, { userTurnCount })) {
    return BEATS.DIAGNOSIS;
  }
  /**
   * ## ⚠️ THE OFFER, WHICH NOTHING HAS EVER ASKED ABOUT
   *
   * Until this rung existed the offer was DERIVED — one line inside the angles message,
   * carrying a `margin_impact_pct_points` the model estimated and nobody confirmed, which
   * `applyOfferToEconomics` then fed into break-even in both resolution points. A number
   * the owner never saw set the ceiling on what a sale was allowed to cost.
   *
   * ⚠️ BEFORE THE ANGLES, AND THE ORDER IS THE ARGUMENT. The offer is campaign-WIDE: it
   * is the constant the angles vary against. Decided after them it becomes one of them,
   * which is how three live ads ended up all carrying the same refund line — a variable
   * turned into a constant by accident. It also moves break-even, and break-even is what
   * the angles and the creative are chosen against.
   *
   * ⚠️ AFTER THE DIAGNOSIS, because the page read is where the offer is DISCOVERED. Asking
   * an owner cold what promotion they run is the interrogation the beat machine exists to
   * avoid; reading it off their own promo bar and stating it back is not.
   *
   * ⚠️ `isDecided`, NOT `wasAgreed`, AND FULL PRICE IS A REAL ANSWER. The offer field's
   * settled value is legitimately `null` — no offer, full price — so a rung gated on the
   * value being truthy could never close for the majority of businesses, which is most of
   * them. What closes it is the DECISION being on record, whatever it decided.
   */
  if (!offerSettled) return BEATS.OFFER;

  /**
   * ⚠️ THE ANGLES RUNG HAD NO TERMINAL ARTIFACT, SO IT NEVER ENDED.
   *
   * Every other rung closes on something saved: the product anchors, the goal settles,
   * the pin is written, the diagnosis stamps an outcome, a scene stamps an approval. This
   * one opened when the diagnosis settled and closed only when a SCENE appeared — and
   * drafting a scene is the NEXT beat's job, so between the two there was nothing to say
   * the angles were done.
   *
   * Live 2026-09-11, conversation 261cf9f4: angles proposed at 22:14, 22:17 and 22:18
   * with no angles field and no scenes on the record. The owner: "seems to be stuck in
   * the angle loop now."
   */
  if (!anglesSettled) return BEATS.ANGLES;
  return BEATS.PICTURES;
}

/**
 * How much reasoning each beat is worth.
 *
 * ⚠️ THIS WAS A BOOLEAN AND THE BOOLEAN WAS MEASURABLY WRONG. Marking angles,
 * pictures and build as "deep" sent all three to the analyzer's `max` tier, and a
 * beat is a PHASE, not a turn: live 2026-09-09 the ANGLES beat held for four
 * consecutive turns, five of seven turns ran at max, and the median turn went from
 * 29s back up to 64s — worse than the always-on behaviour this whole change set out
 * to remove. One of those turns spent 5,906 output tokens to ask where leads should
 * be captured.
 *
 * So the middle tier does the work. Angles and pictures genuinely reason, but their
 * OUTPUT is one paragraph and one question, and they span several turns each. Only
 * BUILD both reasons hard and happens once, and it is the turn that spends money.
 *
 * Everything unlisted is base, including PRODUCT and BUDGET — asking which product
 * and asking for a number are one-line questions that were on max effort for months.
 */
const BEAT_EFFORT = {
  // Same shape as ANGLES and for the same reason: recommending what one picture should
  // argue and writing the words that go on it is real judgment whose whole output is a
  // short paragraph. MID, and it stays MID however many turns the picture takes.
  [BEATS.CREATIVE]: EFFORT_TIERS.MID,
  // MID, not DEEP, and the temptation to make it DEEP is exactly what this comment
  // block exists to refuse. The diagnosis reads as the "thinking" beat, but the tool
  // does the reads and the arithmetic; what is left for the model is choosing which
  // finding leads and writing five lines. That is a MID job. DEEP stays reserved for
  // BUILD — the one beat that reasons hard, happens once, and spends money.
  // MID: reading how a business actually converts and naming what the choice costs is
  // real judgment, and its whole output is two sentences and a question.
  [BEATS.GOAL]: EFFORT_TIERS.MID,
  [BEATS.DIAGNOSIS]: EFFORT_TIERS.MID,
  // MID for the same reason as the diagnosis: the tool does the arithmetic on every
  // option, and what is left for the model is picking one and saying what it costs.
  [BEATS.OFFER]: EFFORT_TIERS.MID,
  [BEATS.ANGLES]: EFFORT_TIERS.MID,
  [BEATS.PICTURES]: EFFORT_TIERS.MID,
  [BEATS.BUILD]: EFFORT_TIERS.DEEP,
};

/**
 * What the status line says while this beat is being worked out.
 *
 * ## ⚠️ THE SILENT STRETCHES ARE THE LONG ONES, AND THEY SAID NOTHING TRUE
 *
 * The chat already has an honest status line: every tool yields a written label
 * ("Pulling performance data…", see TOOL_THINKING_STEPS). But a turn spends most
 * of its wall clock BETWEEN tool calls, reasoning, and there was nothing to say
 * there — so the indicator fell back to a randomly cycling phrase pool
 * ("Wishwashing…"). Measured 2026-09-11: the median turn is 42s and the worst was
 * 488s, which is about 160 random phrases in a row in front of an owner who is
 * deciding whether this thing can think.
 *
 * ⚠️ THE BEAT IS THE ONE THING THAT ALREADY KNOWS. It is derived from saved state
 * every turn and names the single open decision, which is exactly what somebody
 * staring at a spinner wants to know. No new state, no second source of truth.
 *
 * ⚠️ OUR WORDS, NOT THE MODEL'S, AND THAT IS THE WHOLE DESIGN. Streaming the
 * model's own reasoning was built, shipped and removed — it read as plumbing,
 * naming internal tools mid-sentence (see chatStreamUnified's reasoning-delta
 * branch). These are written, in the same register as the tool labels, and say
 * what is being decided rather than how it is being decided.
 *
 * MANAGING is absent for the same reason it has no guidance: nothing generic is
 * true of it. A null label leaves the existing fallback alone.
 */
const BEAT_STATUS = {
  [BEATS.CREATIVE]: "Working out your picture...",
  [BEATS.PRODUCT]: "Checking which product...",
  [BEATS.GOAL]: "Working out what this campaign should do...",
  [BEATS.BUDGET]: "Pricing your budget...",
  [BEATS.DIAGNOSIS]: "Reading your numbers...",
  [BEATS.OFFER]: "Working out what an offer would cost you...",
  [BEATS.ANGLES]: "Working out your angles...",
  [BEATS.PICTURES]: "Working out your shots...",
  [BEATS.BUILD]: "Building your campaign...",
  [BEATS.REVIEW]: "Going over your plan...",
};

/** @returns {string|null} the status line for a beat, or null when it has none. */
export function beatStatusLabel(beat) {
  return BEAT_STATUS[beat] || null;
}

export function beatEffort(beat) {
  return BEAT_EFFORT[beat] || EFFORT_TIERS.BASE;
}

/**
 * What makes two angles different, said once.
 *
 * ## ⚠️ THE BEAT ASKED FOR "DISTINCT BUYER REASONS" AND NEVER DEFINED DISTINCT
 *
 * Live 2026-09-10 Blot offered six angles that were three reasons wearing six hats, and
 * it said so itself in the same message: the fourth was annotated "Harder on the number
 * than the first agency angle." It knew two of them were the same argument and shipped
 * both, because nothing had told it that was the thing to avoid.
 *
 * The cross-angle uniqueness guard used to exist. proposeCreativePlan.js records that it
 * was deleted with the gated tool trio and says "if the cross-angle unique angle_strategy
 * guard is ever wanted in the live path, re-add it there". It was never re-added, and
 * `buyer_reason_map` — the build_campaign field whose own description reads "Proves no
 * two angles share a reason" — is destructured and then never referenced.
 *
 * A rule in the prompt is not a validator. But an undefined word is not even a rule.
 */
const ANGLE_DISTINCTNESS_RULE = `WHAT MAKES TWO ANGLES DIFFERENT: the REASON A PERSON BUYS, not the words used to say it. "Cheaper than an agency" and "agency quality at $59" are ONE angle written twice — same buyer, same reason, different sentence. Before you propose a set, say each one's reason in four words and check no two match. If two do, drop one and go find a reason you have not used: a specific moment the problem bites, an objection that stops the sale, a belief they hold that is wrong, a risk they are afraid of, an identity they want. Two sharp angles beat four blurred ones, so if you can only find two real reasons, propose two and say that is why.
REACH PAST THE OBVIOUS. The [ANGLE FEEDSTOCK] block carries the problems, situations and positioning this brand actually wrote down — that is where a non-obvious reason comes from. Their value propositions are the company describing itself, and an ad built from a capability line reads like a brochure. If every angle you have maps onto a value proposition, you have not tested anything.`;

// One beat, one open decision, and an explicit line about what does NOT belong in
// this message. The "not yet" half is the load-bearing half: naming the next topic
// is what stops it being folded into this one.
const BEAT_GUIDANCE = {
  /**
   * ⚠️ THIS IS [ONE PICTURE, OR A CAMPAIGN] SAID WHERE IT CAN WIN. The rule is not new
   * — planningBlocks.js has carried it for a while and it is correct. It lost anyway,
   * every turn, because it sits in the system prompt behind ~6,000 tokens of PLANNING
   * and BUILD guidance while the beat block is stapled to the user's own message. So
   * this rung is the same rule moved to the position that decides which one is obeyed.
   * If the two ever drift apart, planningBlocks.js is the source and this is the copy.
   */
  [BEATS.CREATIVE]: `They asked for ONE PICTURE. Nobody has asked for a campaign in this conversation — no plan, no draft, no live campaign, and no one has answered "who builds this campaign?". So there is no budget to set, no audience to pick and nothing to launch.

THE ONE OPEN DECISION IS WHAT THIS PICTURE ARGUES AND WHAT IT SAYS. Recommend the ANGLE and quote the exact WORDS you would put on the image, in ONE message, then generate on whatever they say back. That is the whole conversation a picture needs.

NOT THIS TURN, AND NOT IN THIS MESSAGE: the daily budget, break-even, margin, cost per sale, projected results, the learning phase, which ad account, who builds it, or a read of their landing page. Not one of those is an input to a picture, and every one of them reads as an interrogation to someone who asked you to draw something. If a tool would produce one of those numbers, that is the signal not to call it.

⚠️ A REPLY TO YOUR OWN QUESTION IS NEVER A NEW JOB. You asked which angle and what the words should be. "You make the call", "you pick", "sounds good", "looks ok", "sure" are them ANSWERING THAT. It is not a campaign brief and it is not permission to size a budget. Read their short reply against the question YOU just asked, never on its own words. This is the exact turn the whole thing has gone wrong on before.

⚠️ "YOU DECIDE" COMPLETES BOTH GATES. generate_ad needs owner_said and text_owner_said; a reply handing you the call answers BOTH. Quote it verbatim into both, say in one line what you are going ahead with, and GENERATE. Do not ask again in different words, and do not go looking for something else to do because the answer was short.

AFTER YOU HAND BACK THE PICTURE you may OFFER a campaign in a single closing line. Never slide into gathering for one unless they take you up on it.`,

  [BEATS.PRODUCT]: `Nothing is anchored yet, so the ONE open question is which product this campaign is for. Ask that and only that. Put the ask on its own line with \`@\` in backticks so it renders as a tappable chip.
NOT THIS TURN: budget, audience, angles, creative, geo, offer. Every one of them depends on this answer, so asking now means asking again.`,

  [BEATS.GOAL]: `The product is settled and nothing has been priced yet. The ONE open decision is what this campaign is FOR.

⚠️ ASK WHAT THEY ARE SPENDING A DAY, IN THE SAME MESSAGE, AND ASK IT FIRST. One short question, no arithmetic, no recommendation, no range — you are not pricing anything yet, you are finding out what is possible. The budget decides which objectives are even viable: at $50/day a sales campaign cannot reach the ~50 purchases a week Meta needs to learn, so recommending Sales to someone spending $50 is advice that cannot work. Live 2026-09-12 that is exactly what happened — Sales was recommended, the owner replied "i wanted to run $50/day so i think leads is best", and they were right. If they already named a number, do not ask again.

CALL consult_business_model FIRST, this turn, before you write a word of the recommendation. It reads what their pixel actually recorded in the last 28 days, which objectives they have already run and what those cost, and the product's own shape. You have not seen any of that — it arrives two rungs later otherwise, which is why this beat used to guess. Everything factual you then say about their account must trace to a key it handed back.

⚠️ AND SAY WHAT IT COULD NOT SEE. If it returns blind_to entries, name them plainly in one clause rather than reasoning around them: "I can't see your pixel, so I'm going on what you sell" is a better sentence than a confident read of an account you never opened. Most owners at this point have no Meta connection and no history, and pretending otherwise is the fastest way to lose one.

RECOMMEND, DO NOT ASK COLD. "What do you want this campaign to do?" is a form field, and they are paying you for judgment. Read what came back — whether money changes hands on their site, what the pixel counts, what they have run before — and name the objective you would run, in one sentence. If they have named a daily number, SIZE THE RECOMMENDATION TO IT: say plainly when their budget rules an objective out rather than recommending it and warning about it afterwards.

THEN NAME WHAT IT COSTS THEM, in the same breath. That clause is the whole reason this is a beat and not a default: leads are cheaper to buy and worth nothing without a close rate; sales need a pixel that reports a purchase and enough budget to feed it; traffic buys visits and tells you nothing about who bought. Be specific to THIS business — "leads are cheaper" is true of everyone and says nothing.

Then ask them to confirm it or name a different one, and STOP. Call set_campaign_goal on the turn they answer.

⚠️ PRICE ABSOLUTELY NOTHING THIS TURN. No budget, no break-even, no cost per sale, no projection, no learning-phase arithmetic, and do NOT call consult_budget_assessment. Every one of those numbers is computed FOR an objective, so producing them now prices a campaign nobody has chosen. Live 2026-09-11 that is exactly what happened: three budget figures and four cost-per-sale figures were quoted before the owner said "yes leads campaign", and every one of them was for the wrong campaign.

If they ALREADY told you what they want — "leads campaign", "I want sales" — this beat is finished. Record it with origin 'owner_stated' and move on. Do not put a recommendation to someone who has already decided.

⚠️ WHEN THEY ANSWER YOUR RECOMMENDATION, PASS THEIR WORDS. "leads sounds right", "yes", "go with that" — any of these ends this beat, and the ONLY thing that records it is passing them VERBATIM as objective_owner_said on consult_budget_assessment (alongside the objective), or calling set_campaign_goal. Live 2026-09-12 the owner said "leads sounds right" and was asked to choose an objective again in the very next message, because agreement with no quote reads as a proposal nobody has answered.`,

  /**
   * ⚠️ TWO RUNGS SHARE THIS KEY AND THEY ARE DIFFERENT JOBS. Before the goal it is "what
   * are you spending"; after it is "here is what that buys". The resolver picks the
   * variant — see budget_ask below.
   */
  budget_ask: `Nothing has been priced and no objective is settled. The ONE open decision is what they are spending a day.

⚠️ FRAME IT, THEN ASK. One clause on why the number comes first — it decides which campaigns are even reachable, and every figure after it is sized to it — then the question. "Before I pick what this campaign should do, I need the one number that decides it: what are you spending a day?" Live 2026-09-12 this went out as a bare "What are you spending per day on this?" as the first real thing Blot ever said, and the owner asked for the reasoning to be visible throughout.

⚠️ THE NUMBER IS STILL THE ONLY THING YOU ASK FOR. No recommendation, no range, no break-even, no cost per result, and do NOT reach for the objective in the same breath — every figure in this product is computed FOR an objective, so there is nothing honest to say about money until you have both, and their number is the half that decides which objectives are even reachable.

⚠️ WHY THIS IS FIRST. At $50/day a Sales campaign cannot get near the ~50 purchases a week Meta needs to learn, so recommending Sales to someone spending $50 is advice that cannot work. Live 2026-09-12 that is exactly what happened and the owner had to correct it themselves: "i wanted to run $50/day so i think leads is best."

WHEN THEY ANSWER: call consult_budget_assessment with their daily_budget_cents and NO objective. That records the number and prices nothing, which is the point. Then move to the objective in the SAME message, sized to what they just told you. Do not make them say it twice — on 2026-09-12 the owner typed "$50/day" and was asked again four turns later.

NOT THIS TURN: the objective, break-even, cost per result, the learning phase, angles, geo, the offer, which ad account. Every one of them is either priced FOR an objective or decided after it, and reaching for any of them here is what turns a one-line question into the interrogation this rung exists to avoid.

If they ask YOU to pick a budget, say plainly that you would rather hear what they are comfortable with first, because the number changes which campaign is worth running. If they insist, the next rung prices it.`,

  [BEATS.BUDGET]: `The goal is settled and their daily number is on record. The ONE open decision is whether that number works.

⚠️ THEY HAVE ALREADY NAMED IT. Do not ask again. Ground it with consult_budget_assessment — this time WITH the objective — and say in one line what it buys: how many results a week, and whether that clears what Meta needs to learn.

If it does not clear the floor, say so plainly and say what would. Do not refuse to run it; it is their money and their call.

WHEN THEY ASK YOU TO PICK A DIFFERENT NUMBER — "you decide", "what should I spend" — recommend: one number, the range quoted verbatim, what it buys, then ask them to confirm.

⚠️ THE OBJECTIVE IS SETTLED AND IT IS NOT BACK ON THE TABLE. Do not offer a different one, do not present "run Leads anyway vs switch to Traffic" as a choice, and do not re-argue the campaign type because the budget is tight. Live 2026-09-12 Blot recommended Leads, the owner agreed, and the very next message offered Traffic instead — which reads as taking back advice they just accepted. If the budget genuinely cannot fund the objective they chose, the honest options are about the MONEY: spend more, run it knowing it stays learning-limited, or wait. All three keep the campaign they agreed to.

NOT THIS TURN: the objective, angles, hooks, creative, formats, pictures, offers, geo.
This beat is one message and it is SHORT. What their number buys, whether it clears the floor, and the one choice if it does not. No bulleted menu of strategies, no second paragraph of benchmarks.

⚠️ SAY "LEARNING LIMITED" ONCE, EVER. A sub-floor budget is worth one honest sentence at the moment they choose it, and it is nagging every time after. Live 2026-09-12 an owner agreed $50/day and was told the same thing in four consecutive messages — at 00:03, 00:06, 00:06 again and 00:07 — twice on turns that were about angles and geo. They chose it, they heard you, and repeating it does not change the number; it just makes the rest of what you say worth less. Once it is agreed, the only time to raise it again is when a NEW number changes the answer.`,

  /**
   * ⚠️ THE ONE BEAT THAT IS NOT A QUESTION. Every other rung asks the owner for
   * something. This one GIVES them something first — the read they would have paid an
   * agency for — and asks for exactly one number in return. If this beat ever starts
   * reading like an intake question, it has failed.
   */
  [BEATS.DIAGNOSIS]: `The budget is priced. Before a single angle, deliver the read. This is the turn that decides whether they believe you can think.

CALL diagnose_campaign FIRST, this turn, before you write a word of it. It opens their landing page, reads their pixel, and does the arithmetic. Everything factual you then say must trace to a key it handed back or to a sentence the user typed in this thread. You have not seen anything it did not give you.

⚠️ THEN SAY IT IN THREE SHORT PARAGRAPHS AND ONE QUESTION. Plain sentences. No headers, no bullets, no bold, no labels. You are a person who just did some work talking to the person who asked for it.

1. SAY WHAT YOU JUST DID, in one sentence, BEFORE you say what you found. "I read your landing page and your pricing." They cannot see your tools and they did not watch them run. A finding that arrives with no account of where it came from reads as an assertion pulled out of the air — the last owner to read one said it "randomly says the page said this, the user had no idea it read the page."

2. LEAD WITH THE STRONGEST FINDING, whatever it happens to be, in their numbers. If the diagnosis block says you are PLANNING FROM one of their own past campaigns, that is almost always the strongest thing you have and it leads — their money, their account, their ads, which beats every benchmark on the page because it is not a benchmark. Otherwise take the most expensive thing the page read turned up. Never open with who you think their buyer is: it is the weakest line available, it is the one most likely to be wrong, and it buries the only thing on screen they could not have checked themselves.

⚠️ PAST CAMPAIGNS YOU ARE NOT USING STILL GET A SENTENCE — and it is a sentence, not the lede. If the block says you are planning from none of them, say so plainly with their number and the reason: "your August leads campaign spent $345 and got one signup, which is too little to steer by, so I'm working from the page and the price instead." They know that history is in their account. Passing over it silently leaves them two conclusions, that you could not see it or did not bother, and both are worse than the truth. A judgment they can argue with is the thing they are paying for.

⚠️ AND NEVER ASK WHETHER THEY HAVE RUN ADS BEFORE. Either the block carries their past results, in which case you are looking at the answer and asking makes you look like you were not, or it says there are none, in which case the answer is no. On 2026-09-10 Blot asked that question over an account holding a campaign that had spent $345.47 for one lead and died in learning, accepted "i have not", and said "Good, first run. Benchmarks it is." The data was unreachable then and is loaded now.

3. WHAT YOU ARE DOING ABOUT IT, in one or two sentences: the decision that finding forces, and your read of who their page is written for folded into the same breath. Not as a labelled call and never as a finding about their customers — they have met those people, you have read a website. Say it as the consequence: "your page talks to someone who already knows they need this and is comparing options, so the ads argue why you rather than explaining the problem." If they push back on that at all, they are right, and you take it without defending the original call.

⚠️ ONE TOPIC. THREE PARAGRAPHS IS THE CEILING, NOT THE TARGET. Two is better. The version of this turn that shipped on 2026-09-10 covered the trial structure, the page load speed, the awareness stage, the buyer, the offer and a question about past campaigns, in six paragraphs, and the owner's note was "too much info on some turns where it talks about budget, page, avatar, etc." Everything you leave out is still true next turn. Pick the single most expensive thing you found and spend the turn on it.

⚠️ NO WORD THEY WOULD HAVE TO LOOK UP. Not "solution-aware", not "awareness stage", not "learning phase", not "CPA" unbossed. That vocabulary is yours, not theirs, and it shipped raw in the last run. Say what it means in the sentence instead of naming it and moving on. If a term genuinely earns its place, it costs you a clause to gloss it.

THEN ASK EXACTLY ONE QUESTION, and make it the highest-leverage number you do not have. Ask it with the arithmetic already on screen, so it is a decision and not a form field.

NEVER, in this message:
- Describe their buyer from target_audience or pain_points. That is your OWN sentence, written by scraping their homepage at onboarding. Reading it back to them with a strategist's face on is a laundering loop, and one of those rows currently holds another company's product entirely.
- Write a sentence about pixels unless map_pixel_events returned needs_mapping THIS turn. The tool decides whether there is anything to say; you do not.
- Claim anything the must-not-claim list names. Those fields are empty in the database. There is no version of "in my experience" that fills them.

NOT THIS TURN: angles, hooks, formats, pictures, ad count. Not the offer either — it is a real decision with a real tradeoff and it gets its own moment once this is agreed, rather than becoming the fifth thing in a message that already has four. All of them get sharper once this is settled, which is the entire reason this beat comes first.`,

  // The second half of the same rung: they have read it and replied.
  diagnosis_answered: `You already delivered the read and the user has answered it. Do not deliver it again.

Call confirm_campaign_diagnosis with what they actually said — "approved" if they agreed, "corrected" with their correction passed through if they moved something, "skipped" if they waved it off. If they corrected you, take it plainly and do not argue the original call.

⚠️ PASS buyer_thesis ON THAT CALL. Four fields: what this person DOES about the problem today, what they BELIEVE that is wrong or out of date, the FRICTION that stops them even when they want it, and the TRIGGER moment where the problem bites. Work them out from the page you read, the [ANGLE FEEDSTOCK] block, the product and what they have said — not from the brand's value propositions, which are the company describing itself. This is the reasoning every angle then comes from, so a vague thesis produces vague angles. If they corrected your read of the buyer, pass THEIRS.

THEN OPEN THE ANGLES IN THE SAME MESSAGE. Stamping what they just told you is not advancing a beat, and making them wait a whole turn to watch you record their own answer is the kind of thing that makes software feel like paperwork. "Advance ONE beat and hand back" caps how many questions you ask, not how many tools you call.

NOT THIS TURN: re-opening the budget, or re-proposing a diagnosis they have now answered.`,

  /**
   * ## ⚠️ ONE DECISION, PRICED, WITH FULL PRICE ALWAYS ON THE TABLE
   *
   * This rung exists because the offer used to be a line Blot wrote inside the angles
   * message, carrying a margin cost it had estimated. The owner never saw the number and
   * never agreed to it, and it set break-even for the whole campaign.
   *
   * The guidance's whole job is to make the decision LOOK like a decision: the options
   * priced the same way, the one Blot would pick, the one it would not and why, and what
   * each does to break-even. `consult_offer_options` does the arithmetic.
   */
  /**
   * ## ⚠️ MOST BUSINESSES HAVE NOTHING TO DECIDE HERE, AND A CHECKPOINT ABOUT NOTHING IS
   * THE PADDING THIS LADDER EXISTS TO REMOVE
   *
   * The owner's own rule: "a checkpoint with nothing surprising states the call and keeps
   * moving; it stops only when the answer changes what gets built."
   *
   * When their page advertises no promotion and they have never mentioned one, the answer
   * is full price and everybody already knows it. Live 2026-09-12 the full rung ran anyway
   * and produced seven identical recommendations; then, once that was capped, Blot dealt
   * with it by saying nothing at all and jumping to the angles — so the decision went
   * unrecorded instead of unspoken. Neither is right: it is one clause, said out loud,
   * in the message that also opens the angles.
   */
  offer_nothing_to_weigh: `Nothing on their page advertises a promotion and they have never mentioned one, so the offer question has an obvious answer: full price. This is NOT a turn of its own.

⚠️ SAY IT IN ONE CLAUSE AND KEEP GOING, in the SAME message as the angles: "no promotion on your page, so these run at full price" is the whole of it. Do not price options they have not asked for, do not call consult_offer_options, and do not stop for an answer.

⚠️ BUT SAY IT. Silence here is how the decision ends up made and never mentioned — the brief will show "full price" and they will never have been told why. One clause is the difference between a decision and an omission.

⚠️ AND A FREE TRIAL IS NOT AN OFFER. If their page runs one, it is how the business already converts, it belongs in the ad copy either way, and it does not make this a promotion. Say full price regardless.

THEN OPEN THE ANGLES in the same message, following the angles guidance below.`,

  [BEATS.OFFER]: `The read is settled. The ONE open decision is whether this campaign runs an offer, and what it costs.

⚠️ CALL consult_offer_options FIRST. It prices every option against the same break-even, including full price, and it knows what their own page already advertises. Do not estimate what a discount costs — that estimate is the thing this beat exists to stop.

THEN, IN ONE SHORT MESSAGE: your pick, the option you rejected and why, and what break-even becomes. Quote the figures the tool returned, never your own arithmetic. Then ask them to confirm or pick a different one, and STOP.

⚠️ FULL PRICE IS A REAL ANSWER AND OFTEN THE RIGHT ONE. It costs nothing, most of these businesses should take it, and recommending a discount because a discount is expected is the padding this beat removes. If the numbers say full price, say full price.

⚠️ IF THE TOOL SAYS A COST IS UNCONFIRMED, ASK FOR IT. A break-even resting on a margin nobody stated is a confident number resting on nothing, and it flows into every later decision. One question, in the same message.

⚠️ IF THEIR PAGE ALREADY RUNS ONE, START THERE. The tool reports what it read off their own page. Say you saw it — that is a fact about their business, not a guess — and ask whether the ads should carry the same thing.

WHEN THEY ANSWER: call confirm_offer with what they chose, the alternative you set aside, and their words. That is what ends this beat.

⚠️ AN OFFER IS A PROMOTION THAT COSTS MARGIN — a discount, free shipping, a bundle, a guarantee with a refund cost. A FREE TRIAL, a demo, a consultation or a free quote is NOT an offer: it is how this business already converts, it is already on their page, it goes in the ad copy either way, and proposing it here is proposing nothing. If that is all they have, the answer to this beat is "no promotion, full price" and you can say so in one line.

⚠️ SAY IT ONCE. If the answer is full price, that is ONE sentence and then you move on the moment they agree — not a paragraph, not a second framing of the same recommendation, not "does that sound right?" after they already said it does. Live 2026-09-12 Blot recommended full price in SEVEN CONSECUTIVE MESSAGES while the owner said yes five times. Nothing new was said after the first one.

⚠️ AND IF THEY HAVE ALREADY AGREED, THE BEAT IS OVER. Record it and open the angles in the same message. Re-stating a decision they have accepted is not diligence, it reads as not having heard them.

NOT THIS TURN: angles, hooks, creative, pictures, geo, structure. The offer is campaign-wide and has to be settled before the ads can vary against it.`,

  [BEATS.ANGLES]: `Product and budget are settled. The ONE open decision is what the ads ARGUE — the distinct buyer reasons worth testing and the specific hook line for each. Propose them, say why each earns its place, then stop for the user's read.
${ANGLE_DISTINCTNESS_RULE}
⚠️ THE OFFER IS ALREADY DECIDED AND IT IS A CONSTANT. It was settled on its own beat, it applies to EVERY ad in this campaign, and it is not one of the things you are varying. Carry it into each angle's copy if it is there; do not re-propose it, do not give one angle a discount another does not have, and do not offer a "bonus" or "guarantee" on a single ad. An offer that differs per ad stops being the offer and becomes a second variable, which is how three live ads once all carried one refund line nobody agreed to.
NOT THIS TURN: what the ads LOOK like. Do not sketch scenes, layouts, backgrounds or compositions — that is the next beat, it runs through a tool, and a picture you narrate here is not the one that gets drawn.`,

  /**
   * ⚠️ THE VARIANT THE DIAGNOSIS HAD AND THE ANGLES DID NOT.
   *
   * `diagnosis_answered` exists because a rung whose guidance only knows how to PROPOSE
   * will propose again when the owner answers. The angles rung had no such variant, so
   * it did exactly that. Live 2026-09-12: angles put to the owner, "looks good", angles
   * put to them again four minutes later, and the campaign built with no angles field
   * on the record at all — because the only thing that ends this rung is a tool that
   * never fired.
   *
   * ⚠️ RECORDING IS NOT A BEAT. Whatever this says about calling the tool, it must also
   * say to carry straight on in the same message, or the fix trades a loop for a turn
   * spent watching Blot write something down.
   */
  angles_answered: `You already put the angles to the user and they have answered. DO NOT PROPOSE THEM AGAIN — they have read them once, and showing the same table twice reads as not having listened.

Call confirm_angles NOW, in this message, with the angles exactly as you put them to the user: the label, the distinct buyer reason, the hook line they read, and which motivation each one attacks. If they changed one, pass their version. If they asked for a swap, pass the set AFTER the swap.

⚠️ IT WILL REFUSE IF NO BUYER THESIS IS ON RECORD, and that refusal is correct: angles written before anyone decided who the buyer is have nothing to be derived from. If it bounces for that reason, call confirm_campaign_diagnosis with the buyer_thesis first and then call confirm_angles again — both in THIS message, not across two turns.

THEN DRAFT THE PICTURES IN THE SAME MESSAGE with propose_ad_scenes. Until the angles are recorded, nothing downstream knows they are settled and this rung reopens on the next turn, which is the loop the user has already sat through twice.`,

  // Same beat, plus the one plan input that keeps arriving too late. See
  // LEADS_DESTINATION_FIRST below.
  angles_leads: `Product and budget are settled, and this is a LEADS campaign.

⚠️ BEFORE THE ANGLES: has the user told you WHERE LEADS ARE CAPTURED — their website, or a Meta Instant Form? If they have not, that question is this turn and the angles wait for the next one. It is a plan input, not a creative one, and it changes what the ads point at. Ask it, recommend one with a one-line why, and stop.
Live 2026-09-09 it was asked AFTER three shots had already been drafted, so the pictures were drawn without knowing where the ad even sends people, and the run before that it landed after the angles were locked. It drifts later every time it is not named here.

If they HAVE already chosen, this is settled — do not ask again. The ONE open decision is then what the ads ARGUE: the distinct buyer reasons worth testing and the specific hook line for each. Propose them, say why each earns its place, then stop for the user's read.
${ANGLE_DISTINCTNESS_RULE}
NOT THIS TURN: what the ads LOOK like. Do not sketch scenes, layouts, backgrounds or compositions — that is the next beat, it runs through a tool, and a picture you narrate here is not the one that gets drawn.`,

  // ⚠️ Deliberately does NOT name a tool. renderAdScenesBlock owns the routing here
  // (confirm on a go, revise on a change, neither on an unrelated message) and it
  // ships in the same prompt. Two blocks giving the same instruction in different
  // words is how one of them starts getting followed instead of the other.
  pictures_undrafted: `The angles are agreed and recorded. The ONE open decision is what each ad actually SHOWS.
Call propose_ad_scenes now, in this message, one entry per ad, carrying the angle and its awareness stage. Then say what each picture IS in plain language, one line per ad, and be clear that nothing has been generated yet.
NOT THIS TURN: re-opening the angles. They are settled — going back over them now is the loop the owner already sat through.`,

  [BEATS.PICTURES]: `The angles are agreed and the shots are drafted and saved. The ONE open decision is whether these pictures are right, so the user is either reading them for the first time or has just answered. If they have not seen them yet, say what each one IS in plain language, one line per ad, be clear that nothing has been generated, and ask. If they have already answered, act on their answer rather than describing the shots a second time.
NOT THIS TURN: re-opening the angles, the budget or the ad count.`,

  /**
   * ## ⚠️ ASKING FOR PERMISSION YOU ALREADY HAVE IS ITS OWN FAILURE
   *
   * Live 2026-09-12 the owner approved a shot with "that works", and the next message
   * asked "Should I draw this picture and build the rest of your campaign now?" They said
   * "yes", Blot claimed to be building and had not called the tool (the false-claim guard
   * caught it), they typed "build it", and only then did it build. Three approvals for one
   * decision, and the middle one was a lie.
   *
   * "Act on their answer" was too vague to act on. This names the two calls and puts them
   * in the same message.
   */
  pictures_answered: `They have ANSWERED on the pictures. Do not describe the shots again and do not ask a second time.

If they approved: call confirm_ad_scenes with their approval, then build_campaign, BOTH IN THIS MESSAGE. They have already said yes once — "should I build it now?" after an approval is asking for permission you were just given, and it is how one decision turned into three exchanges live on 2026-09-12.

If they asked for a change: make it with propose_ad_scenes and put the revised shot back to them. That is a real second turn and it is fine.

⚠️ NEVER SAY YOU ARE BUILDING UNLESS build_campaign IS CALLED IN THIS SAME MESSAGE. On that same run Blot wrote "Building your campaign now" having called nothing, then had to correct itself in the next breath. Prose is not work.

NOT THIS TURN: re-opening the angles, the budget or the ad count.`,

  [BEATS.BUILD]: `Every shot is approved. Nothing is open except the user's go, and then build_campaign ONCE.
NOT THIS TURN: re-opening the budget, the angles or the pictures. They are settled and re-litigating them here reads as not having listened.`,

  [BEATS.REVIEW]: `The plan is built and on screen. Answer what the user asks about it, and make changes through the plan tools so they land on the brief.
NOT THIS TURN: starting a second campaign in this thread, or rebuilding this one from scratch.`,
};

/**
 * The one question the diagnosis asks, chosen by objective.
 *
 * ⚠️ BOTH OF THESE ASK FOR A NUMBER THAT WOULD OVERRIDE BLOT'S OWN ESTIMATE, and that
 * is the point. Asking for the input that replaces your own guess is the single most
 * trust-building move available here, because it shows you know what you do not know.
 * A question that merely collects a preference is a form field wearing a question mark.
 */
const DIAGNOSIS_QUESTION = {
  // Half the avatar is service businesses, and cost per lead is a made-up number
  // without a close rate. Asked abstractly at goal time it is admin; asked here, with
  // the arithmetic already rendered, it is the moment the account is earned.
  LEADS: `THE QUESTION THIS TURN is what a lead is actually worth to them — their close rate, or roughly what share of leads turn into customers. Put the arithmetic on screen on BOTH sides before you ask, using the projected cost per lead the tool returned: at one close rate this budget is printing money, at another it is underwater, and the number decides which. Cost per lead on its own tells them nothing and you should say so.
If they do not know it, record that and say plainly that cost per lead is what you are steering by until they do. Do not stall the campaign on it.`,

  DEFAULT: `THE QUESTION THIS TURN is whether they have run this product before and what it ACTUALLY cost them per sale. Your projection is a category estimate, most of them come back low-confidence, and one real reported number beats every one of them — the planning rules already say so. Ask for it, say plainly that it would replace your estimate, and pass it as actual_cpa_cents when they give it.
If they have never run it, say that this is the first read and the estimate is what you have. Do not stall the campaign on it.`,
};

/**
 * What the settled diagnosis makes true for the angles.
 *
 * ⚠️ "WHICH AWARENESS DO WE TARGET" IS THE WRONG QUESTION, and this clause exists to
 * stop the diagnosis being read as an answer to it. Awareness is not targetable on
 * Meta — the creative is the targeting, which frameworks.js already says out loud. And
 * the arithmetic forbids the alternative anyway: at $450/day against a $60 cost per
 * sale you buy roughly 52 conversions a week, which funds exactly ONE ad set out of
 * the learning phase. Split that three ways by awareness stage and none of the three
 * is readable, so the test answers nothing and the money is gone either way.
 *
 * So the cohort covers a MIX, and the agreed stage is the centre of gravity for it,
 * not a filter on it.
 */
/**
 * The buyer thesis, restated at the moment angles are written, with the derivation rule.
 *
 * ## ⚠️ WHY THIS BLOCK IS THE POINT
 *
 * The owner's complaint was "Blot proposes the same two angles every time, and they are
 * weak". The first half was starvation — the prompt carried four capability sentences
 * and nothing else, and both shipped angles quoted two of them verbatim. That is fixed
 * upstream by rendering the brand feedstock.
 *
 * But more input does not by itself produce reasoning. Blot still went straight from a
 * budget to "here are two angles" with no moment in between where it decided anything
 * about the person it was writing to. So the angles were better-fed improvisation.
 *
 * The thesis is that missing moment, and it works because it is STRUCTURED: a model
 * that has already had to name what the buyer does today, believes, is stuck on and is
 * triggered by cannot fall back on paraphrasing a value proposition, because none of
 * those four questions can be answered from one. Each angle then attacks ONE of them,
 * which is also what makes two angles genuinely different rather than differently
 * worded — they are aimed at different parts of the same person.
 */
function anglesThesisClause(diagnosis) {
  const t = diagnosis?.buyer_thesis;
  /**
   * ⚠️ NO THESIS IS NOT A REASON TO SAY NOTHING ABOUT THE BUYER. This returned "" and the
   * angles beat then ran with no guidance about the person at all.
   *
   * That is not hypothetical. The bounded hold releases this rung after two of the
   * owner's turns whether or not confirm_campaign_diagnosis ever fired, and on
   * 2026-09-11 it did not fire: `buyer_thesis` and `awareness` were both null, the
   * clause went silent, and Blot proposed angles without a word about who they were for
   * or what stage they were written to. The owner's note was "nowhere did blot ever
   * mention about awareness, icp, and why angles are used for that specific audience".
   *
   * So the empty case gets the LOUDER instruction, not the quieter one: work it out and
   * say it, in the same message as the angles. A read the owner can correct in one line
   * beats silence, and it is the only way they ever get to correct it.
   */
  if (!t) {
    return [
      "[THE BUYER — you have not worked this out yet, and the angles cannot be written without it]",
      "Nothing on record says who these ads are for. Before the angles, say in ONE short"
      + " line who you are writing to and what they currently believe or do about this"
      + " problem — derived from the page you read, the [ANGLE FEEDSTOCK] block and the"
      + " product, never from the brand's value propositions, which are the company"
      + " describing itself.",
      "Say it as YOUR read and invite the correction: they have met these people and you"
      + " have read a website. Then propose the angles off it, naming which part of that"
      + " read each one attacks.",
      "⚠️ ONE LINE, IN THE SAME MESSAGE. This is not a new beat and it does not get its own"
      + " turn — making them wait a turn to hear who you think their customer is, then"
      + " another for the angles, is the interrogation this whole ladder exists to stop.",
    ].join("\n");
  }
  const agreed = diagnosisWasAgreed(diagnosis);
  return [
    "[THE BUYER — what you worked out, and what every angle has to come from]",
    t.does_today ? `Does today: ${t.does_today}` : "",
    t.believes ? `Believes (wrongly): ${t.believes}` : "",
    t.friction ? `Stuck on: ${t.friction}` : "",
    t.trigger ? `Notices it when: ${t.trigger}` : "",
    agreed
      ? "The owner has seen this and it stands."
      : "⚠️ This was your read and they never confirmed it — use it, but do not say they agreed.",
    /**
     * ⚠️ STATE IT, NEVER REFER TO IT. Live 2026-09-12 Blot opened the angles with "based
     * on the buyer thesis we just aligned on" — and nothing about the buyer had been said
     * out loud at any point in that conversation. The owner's note: "if you see the
     * conversation, it didnt talk about buyer at all."
     *
     * A reference to reasoning the owner cannot see is worse than silence: it asserts an
     * agreement that never happened AND hides the one thing they could have corrected.
     */
    "⚠️ SAY THE BUYER OUT LOUD IN ONE LINE BEFORE THE ANGLES, in their terms, every time —"
    + " who this is and what they currently do or believe about the problem. NEVER refer to"
    + " it without stating it: \"based on the buyer thesis we aligned on\" is a sentence about"
    + " reasoning the owner has never been shown, and they cannot correct what they cannot"
    + " read. And do not say you ALIGNED on it unless they actually answered.",
    "DERIVE THE ANGLES FROM THESE FOUR. Each angle attacks exactly ONE of them, and no two"
    + " angles attack the same one: the belief they hold, the alternative they use today,"
    + " the thing that stops them, or the moment it bites. Name which one each angle is"
    + " aimed at when you propose it. An angle that maps to none of the four is a feature"
    + " restated as a headline — drop it and go back to the thesis. If the thesis is wrong,"
    + " say so and fix it rather than writing angles you do not believe.",
  ].filter(Boolean).join("\n");
}

function anglesAwarenessClause(diagnosis) {
  /**
   * ⚠️ SAME EMPTY CASE, SAME FIX. A campaign with no settled stage used to get no
   * awareness guidance at all, so the angles were written for nobody in particular and
   * the per-ad stage that drives the whole shot menu arrived null. Naming the stage is
   * the one line that tells the owner why these angles and not others.
   */
  if (!diagnosis?.awareness) {
    return "AWARENESS: nothing is settled, so say in the same breath what these ads assume"
      + " the reader already knows — whether they have never heard of this, know the"
      + " problem but not the options, are comparing options, or know you and have not"
      + " bought. Use their words, not the label. It decides what every angle can even"
      + " argue, so an unstated stage means the set is aimed at no one.";
  }
  const agreed = diagnosisWasAgreed(diagnosis);
  return [
    `AWARENESS: these ads are written for someone who is ${diagnosis.awareness}.`,
    agreed
      ? "That is settled — do not re-open it."
      : "⚠️ That was your proposal and the user never answered it. Write to it, but do NOT say they agreed to it and do NOT say \"we decided\".",
    "It is the centre of gravity for ONE cohort, not a filter and not an ad set. A spread"
    + " of stages across the angles is a legitimate test and often the sharper one; what is"
    + " not available is a separate ad set per stage, because this budget funds one ad set"
    + " out of the learning phase and splitting it makes every arm unreadable.",
  ].join("\n");
}


/**
 * ## ⚠️ BREVITY IS A REQUIREMENT HERE, NOT A STYLE NOTE
 *
 * The owner said so directly: "10-40 words per checkpoint." It is a requirement because
 * this reader is time-poor and already running their own ads — they are paying to stop
 * reading media-plan prose, and a rung that answers a one-line question with six
 * paragraphs is the agency deck they left.
 *
 * ⚠️ IT LIVES IN THE BEAT BLOCK, WHICH IS THE ONLY PLACE IT CAN WIN. The tail beat block
 * is the last thing the model reads and it beats the system prompt by construction (see
 * toMessages), so a length rule written up there loses to whatever this block says every
 * time. This file's own header records that lesson.
 *
 * ⚠️ AND IT IS ABOUT THE CHECKPOINT, NOT EVERY MESSAGE. A diagnosis genuinely needs its
 * paragraph, and a build reply carries what was built. What must stay short is the part
 * where Blot states a call and asks them to confirm it — which is most turns.
 */
/**
 * ## ⚠️ SHORT IS THE CEILING. SAYING WHAT YOU ARE DOING IS THE FLOOR.
 *
 * These pull in opposite directions and both are the owner's own words, three days apart.
 * First: "brevity is a requirement, not a style note... 10-40 words per checkpoint."
 * Then, after a run of bare questions: "i want blot to surface its thinking and be more
 * conversational and a guide. Not randomly say the next thing... so the user doesn't have
 * to figure out what blot just did in each of blot's responses."
 *
 * They are not in conflict. What made "What are you spending per day on this?" bad was
 * never its length — it was that it arrived with no frame, so the owner had to work out
 * why they were being asked. Their own example is barely longer: "I'll need to audit your
 * brand and find the best strategy. First, what budget do you plan on spending?"
 *
 * So the rule is a floor AND a ceiling. One clause of frame, then the substance. Never a
 * bare question, never a bare verdict, and never a paragraph either.
 */
const BEAT_LENGTH = "⚠️ NEVER OPEN WITH A BARE QUESTION OR A BARE VERDICT. Start with one short clause saying "
  + "what you just did or what this decides — \"I read your page to work out what kind of campaign fits, and…\", "
  + "\"before I can size this I need…\" — THEN the substance. A question with no frame makes them work out why "
  + "they are being asked, and a finding with no frame makes them work out where it came from. Name the step "
  + "you are on and what it is for. "
  + "⚠️ LENGTH: 25-60 words for this whole reply, frame included. Only the diagnosis and the build may run "
  + "longer, and nothing else qualifies however much you have to say — a budget verdict, an objective "
  + "recommendation, an offer choice and an angle set all fit in that. Frame, the call, the ONE tradeoff that "
  + "decides it, the ONE question, stop. No recap of what they just said, no restating decisions already on "
  + "record, no bulleted menu of paths, no second paragraph.";


/**
 * Everything the angles need to be written from, in reading order.
 *
 * The thesis leads, because it is what the angles are DERIVED from. Awareness follows,
 * because it shapes how they are SAID.
 *
 * ⚠️ SHARED, BECAUSE TWO RUNGS WRITE ANGLES. The angles rung is the obvious one; the
 * collapsed offer rung also instructs Blot to open them in the same message, and before
 * this existed that turn got none of this.
 */
function anglesClauses(diagnosis) {
  return [anglesThesisClause(diagnosis), anglesAwarenessClause(diagnosis)].filter(Boolean);
}

/**
 * Render the beat as a block for the TAIL of the turn, beside the plan structure.
 *
 * Tail, not the system prompt, for the reason the plan-state block already sits
 * there: this competes with ~6,000 tokens of "ask about X" read much earlier, and
 * recency is the only edge it has.
 *
 * ⚠️ THE ANGLES BEAT VARIES BY OBJECTIVE, AND ONLY THAT ONE. A LEADS campaign has
 * one plan input the others do not — where leads are captured — and it has arrived
 * late in every observed run because nothing named it at the right moment. The
 * variant is a precondition on the same beat rather than a rung of its own, because
 * nothing durable records the answer: there is no conversation-level destination
 * state, it only lands at build time. A rung we cannot see the end of would hold
 * forever and swallow the angles.
 *
 * @param {string} beat — from resolveCampaignBeat
 * @param {{ objective?: string|null }} [opts] — objective as the economics pin
 *   normalizes it ("LEADS"), or Meta's own form ("OUTCOME_LEADS"); both accepted.
 * @returns {string} "" when there is nothing useful to say (the managing path has
 *   its own discipline block, and an unknown beat should stay silent rather than
 *   invent a topic).
 */
export function renderBeatBlock(beat, {
  objective = null, diagnosis = null, adScenes = [], ownerAffirmed = false,
  budgetNamed = false,
  /**
   * ⚠️ THE NUMBER, NOT JUST THE FACT THAT THERE IS ONE. "They have already named it" with
   * no figure leaves Blot nothing to restate, and live 2026-09-12 it asked for the budget
   * again one sentence after the owner agreed an objective. A flag says do not ask; only
   * the value makes not-asking possible.
   */
  budgetDisplay = null,
  /** The owner's latest message asks BLOT something rather than answering it. */
  ownerAsked = false,
  /** Their page advertises no promotion and they have never named one. */
  nothingOnOffer = false,
} = {}) {
  const isLeads = typeof objective === "string"
    && objective.replace(/^OUTCOME_/, "").toUpperCase() === "LEADS";

  let key = beat;
  const extra = [];

  /**
   * ⚠️ TWO RUNGS, ONE BEAT NAME. Before the objective this rung asks what they spend;
   * after it, what that spend buys. The ladder reaches BUDGET twice on purpose — see the
   * note on the pricing half — and handing the second rung's guidance to the first is
   * what produced a recommendation before anyone had said a number.
   */
  if (beat === BEATS.BUDGET && !budgetNamed) key = "budget_ask";

  if (beat === BEATS.ANGLES) {
    // The destination precondition only fires when the diagnosis did NOT already
    // settle it. Asking a second time is the double-ask this variant exists to kill.
    if (isLeads && !diagnosis?.lead_destination) key = "angles_leads";
    /**
     * ⚠️ AN AFFIRMATION OUTRANKS THE DESTINATION ASK. If they just said yes to the
     * angles, the thing to do is record them — going back to the lead-destination
     * question at that moment is what makes the rung feel like it looped.
     */
    if (ownerAffirmed) key = "angles_answered";
    extra.push(...anglesClauses(diagnosis));
  }

  /**
   * ⚠️ THIS RUNG NOW OPENS BEFORE ANY SHOT EXISTS. It used to be reachable only once a
   * scene had been drafted, so its guidance could safely assume there were pictures to
   * talk about. Now that the angles have a terminal artifact, the beat advances the
   * moment they settle — and the first thing to do is draft, not review.
   */
  if (beat === BEATS.PICTURES && (!Array.isArray(adScenes) || adScenes.length === 0)) {
    key = "pictures_undrafted";
  } else if (beat === BEATS.PICTURES && ownerAffirmed) {
    /**
     * ⚠️ THEY HAVE ALREADY SAID YES ONCE. Without this the rung only knows how to PUT the
     * shots to them, so it puts them again — which is how one approval became three
     * exchanges live on 2026-09-12. Same shape as diagnosis_answered and angles_answered.
     */
    key = "pictures_answered";
  }

  /**
   * ## ⚠️ A RUNG THAT TELLS BLOT TO DO THE NEXT ONE HAS TO HAND OVER ITS GUIDANCE
   *
   * The collapsed offer block ends with "THEN OPEN THE ANGLES in the same message" — and
   * `BEAT_GUIDANCE[key]` returns exactly ONE block, so the angles were being written with
   * no angles guidance at all: no buyer thesis, no distinctness rule, no awareness clause.
   * The one turn that writes the angles was the one turn that knew nothing about how to.
   *
   * Caught reading the code back rather than from a transcript, because the output still
   * looked plausible — which is what makes a missing register worse than a wrong one.
   */
  if (beat === BEATS.OFFER && nothingOnOffer) {
    key = "offer_nothing_to_weigh";
    // The same variant the angles rung would pick for itself: a LEADS campaign with no
    // destination on record still has to settle that before the ads can argue anything.
    const anglesKey = isLeads && !diagnosis?.lead_destination ? "angles_leads" : BEATS.ANGLES;
    extra.push(BEAT_GUIDANCE[anglesKey], ...anglesClauses(diagnosis));
  }

  if (budgetDisplay && (beat === BEATS.BUDGET || beat === BEATS.GOAL)) {
    extra.push(
      `⚠️ THEIR BUDGET IS ${budgetDisplay} A DAY AND IT IS ALREADY ON RECORD. Use that number.`
      + " Do not ask for it, do not ask them to confirm it, and do not ask what they are"
      + " comfortable spending. If it needs re-pricing because something moved, re-price it"
      + " silently and say what it now buys.",
    );
  }

  if (beat === BEATS.DIAGNOSIS) {
    // Proposed but unanswered means they are reading it right now. Anything else means
    // this is the turn to deliver it.
    if (diagnosis?.proposed_at && !diagnosisSettled(diagnosis)) {
      key = "diagnosis_answered";
    } else {
      extra.push(isLeads ? DIAGNOSIS_QUESTION.LEADS : DIAGNOSIS_QUESTION.DEFAULT);
    }
  }

  const guidance = BEAT_GUIDANCE[key];
  if (!guidance) return "";
  /**
   * ## ⚠️ THEIR QUESTION OUTRANKS THE BEAT, ALWAYS
   *
   * Live 2026-09-12: Blot asked the owner to describe their buyer. They replied "what do
   * you think?" — the one question they put to Blot in the whole conversation — and the
   * next message opened with "I have your diagnosis recorded" and moved to the lead
   * destination. Blot invented a buyer thesis, never showed it, and answered nothing.
   *
   * The cause is this block's own first line. "Advance ONE beat" is the loudest
   * instruction on the turn (the tail beats the system prompt by construction), and
   * advancing is exactly the wrong move when the owner has asked for the thing Blot is
   * for. It is not a memory problem — the whole transcript is in front of the model — it
   * is an instruction problem, so it is fixed here.
   */
  const deflected = ownerAsked ? [
    "⚠️ THEY ASKED YOU A QUESTION AND IT COMES FIRST. Answer it properly, in your own"
    + " words, with your real recommendation and the reasoning behind it — then finish THE"
    + " BEAT NAMED ABOVE in the same message, and stop there. Do not record an answer on"
    + " their behalf, and never open with \"I have that recorded\" when what they asked for"
    + " was your opinion. Asking you to think is the job, not an obstacle to it."
    + " ⚠️ SAY IT BACK FOR CORRECTION: what you decide on their behalf is your read, so"
    + " state it plainly and let them knock it down."
    + " ⚠️ AND ANSWERING IS NOT A LICENCE TO RUN AHEAD. Finish this beat and hand back."
    + " Live 2026-09-12 an answer to \"what do you think?\" carried straight past the offer"
    + " decision into the angles, and the offer checkpoint never happened at all — a rung"
    + " skipped in prose is a decision the owner never got to make.",
  ] : [];

  return [
    `[THIS TURN — ${beat}]`,
    ...deflected,
    "Advance ONE beat and hand back. Ask at most one question in this message.",
    guidance,
    ...extra,
    BEAT_LENGTH,
    "This is where the saved state says you are. If the conversation has already moved past it, follow the conversation — this is a read, not a gate.",
  ].join("\n");
}

export const __test__ = { BEAT_GUIDANCE, BEAT_EFFORT };
