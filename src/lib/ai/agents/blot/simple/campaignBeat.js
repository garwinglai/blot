/**
 * campaignBeat — which ONE decision this turn is on, and how to talk about it.
 *
 * ## The problem this exists for
 *
 * Blot asks two and three questions at once, buried in prose. The rule against it
 * already exists (voice.js, "Advance ONE beat, then hand back") and is about 200
 * tokens. It loses, because PLANNING_BLOCK is ~6,000 tokens of which roughly twenty
 * bullets each carry their own imperative to ASK something. Each says "ask once" in
 * isolation and nothing sequences them against each other. When three of those
 * conditions are live on one turn, Blot does exactly what it was told and asks all three.
 *
 * A rule cannot fix that; only removing the competition can. So: derive where the
 * conversation actually IS, and put one short block at the tail naming the single open
 * decision. `PLANNING_BEAT_SECTIONS` in planningBlocks.js then ships only the manual
 * sections that beat needs, so the two name the same decision instead of competing.
 *
 * ⚠️ ADDING A BEAT MEANS ADDING IT TO PLANNING_BEAT_SECTIONS. A test asserts every value
 * of BEATS has an entry, so forgetting fails the build rather than silently shipping the
 * whole manual again.
 *
 * ## ⚠️ THE GUIDANCE STRINGS ARE READ BY THE MODEL. THE COMMENTS ARE NOT.
 *
 * This file used to carry its own incident history inside the prompt strings — dates,
 * transcript quotes, "live 2026-09-12 this happened SEVEN TIMES" — several hundred tokens
 * per beat of shouted post-mortem. Two costs, and the owner named both on 2026-09-12:
 * the replies came out stilted and defensive because the model was reading a defect log
 * rather than a brief, and the actual job was buried under the warnings around it.
 *
 * So the rule is now structural. Anything explaining WHY a rule exists goes in a JS
 * comment, where it is free. The string the model reads says what to do, in the fewest
 * plain words that do it. If a string needs a war story to be obeyed, the rule is
 * probably wrong.
 *
 * ## The ladder is real state, not a new machine
 *
 * Every rung is derived from artifacts the tools already write — the strategy document's
 * fields, the economics pin, approved scenes, a plan id. No schema change and nothing to
 * keep in sync: if the pin is there, the budget was priced, because the only thing that
 * writes it is the tool that prices it.
 *
 * ## Advisory, never a gate
 *
 * The block says what the server can see from what is saved, and says out loud that the
 * conversation wins if it has moved on. That matters for a real case: an upper-funnel
 * campaign has no cost-per-sale projection, so no economics pin is ever written and the
 * ladder would otherwise sit on the brief forever. Same standing rule as everywhere else
 * in this repo — no hard blocks.
 */

import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";
import { diagnosisSettled, diagnosisHeldTooLong, diagnosisWasAgreed } from "@/lib/ads/business/campaignDiagnosis";

export const BEATS = Object.freeze({
  CREATIVE: "creative",
  PRODUCT: "product",
  /** Budget and goal together. They are one conversation and splitting them asked twice. */
  BRIEF: "brief",
  /** What they have already run, what their pixel sees, what their page says. */
  AUDIT: "audit",
  /** Who the ads talk to. Its own beat because two buyers of one product differ. */
  ICP: "icp",
  /** Where in the funnel, and what the alternative costs. */
  AWARENESS: "awareness",
  OFFER: "offer",
  ANGLES: "angles",
  PICTURES: "pictures",
  /** Two registers: present the whole brief, then build it when they say go. */
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/**
 * The campaign path in the order an owner walks it, with the words used to describe each
 * step back to them. Drives the continuity line in every block: which step this is, what
 * just closed, what comes next.
 *
 * ⚠️ THIS IS WHY THE CONVERSATION USED TO FEEL DISCONNECTED. The block named the current
 * beat and nothing else, so Blot could not say "that's your budget settled, now the
 * audit" — it had no idea what had just closed or what was coming. Each turn therefore
 * opened cold, which the owner described as "talking to someone that asks or says a
 * random thing each turn without any follow up".
 */
const PATH = Object.freeze([
  [BEATS.PRODUCT, "which product"],
  [BEATS.BRIEF, "budget and goal"],
  /**
   * ⚠️ NAMED BY WHAT IT ACTUALLY OPENS, NOT BY THE WORD "AUDIT". The label is what Blot
   * repeats back when it says where it is going, so a category noun becomes a vague
   * promise: live 2026-09-12 the brief closed "I'll run the economics and audit the page"
   * and the owner had to guess which page that meant. Their note: "make it more specific,
   * say audit your product's landing page."
   */
  [BEATS.AUDIT, "your past campaigns and your product's landing page"],
  [BEATS.ICP, "who we're targeting"],
  [BEATS.AWARENESS, "where in the funnel"],
  [BEATS.OFFER, "the offer"],
  [BEATS.ANGLES, "the angles"],
  [BEATS.PICTURES, "the shots"],
  [BEATS.BUILD, "the final read"],
]);

/**
 * Has anyone actually asked for a campaign in this conversation?
 *
 * ## ⚠️ THE LADDER USED TO ASSUME THE ANSWER WAS YES, AND IT WAS WRONG BY DEFAULT
 *
 * Every rung below sequences a CAMPAIGN BUILD. None of them had an entry condition: the
 * ladder started at PRODUCT, and one `@`-mention set `active_product_id`, which put the
 * conversation on the budget from the second turn onward. An `@`-mention is not a request
 * for a campaign. It is how you point at a thing.
 *
 * Live 2026-09-11, a six-turn conversation in which the owner never once asked for a
 * campaign: "Generate an ad for @Switch" opened the picture gate correctly, the owner
 * replied "you make the call", and the budget rung answered with a $149.70 break-even and
 * a projected cost per sale. The owner asked for a picture twice and got a media plan.
 *
 * ## ⚠️ FACTS ONLY. NEVER classifyMode's VERDICT.
 *
 * `mode` is a GUESS about the current turn, so a misread hands Blot the campaign manual —
 * the failure being fixed, not a fix for it. Every signal below is an ARTIFACT: something
 * that exists because an owner clicked, approved, or built.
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
 * ⚠️ THERE IS NO `mode` PARAMETER, AND THAT IS LOAD-BEARING. See resolveCampaignIntent.
 * @param {boolean} [s.hasCampaignContext]  a live campaign is in scope
 * @param {string|null} [s.activeProductId] conversation.metadata.active_product_id
 * @param {Object|null} [s.economicsPin]    scoped to the active product by the caller
 * @param {Object|null} [s.diagnosis]       readCampaignDiagnosis(conversation, {productId})
 * @param {number} [s.userTurnCount]        countUserTurns(history), for the bounded hold
 * @param {Array} [s.adScenes]              readApprovedScenes(conversation)
 * @param {string|null} [s.activePlanId]
 * @param {boolean} [s.campaignIntent]      has anyone actually asked for a campaign?
 * @param {boolean} [s.budgetNamed]         a daily number is on the strategy document
 * @param {boolean} [s.goalSettled]         the owner settled what this campaign is for
 * @param {boolean} [s.icpSettled]          a buyer thesis is on record
 * @param {boolean} [s.awarenessSettled]    a funnel position is on record
 * @param {boolean} [s.offerSettled]        the offer question has an answer, full price included
 * @param {boolean} [s.anglesSettled]       the owner agreed the angle set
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
  budgetNamed = false,
  goalSettled = false,
  icpSettled = false,
  awarenessSettled = false,
  offerSettled = false,
  anglesSettled = false,
} = {}) {
  /**
   * ⚠️ THE CAMPAIGN, NOT THE LABEL. This line read `mode === "analyze"` as well, which is
   * the one thing this file's header forbids in capitals. A guess about one message was
   * the FIRST rung of the ladder, so a single misread word skipped every rung below it.
   *
   * And the damage was SUBTRACTION, not substitution, which is why it was hard to see.
   * MANAGING renders no guidance and prices at BASE, so a misread did not hand Blot the
   * wrong instructions. It removed the right ones.
   */
  if (hasCampaignContext) return BEATS.MANAGING;
  if (activePlanId) return BEATS.REVIEW;

  // Scenes outrank the earlier rungs: once a shot exists the conversation is past the
  // brief whatever those fields say, and a half-approved set is the picture beat even
  // though some ads already have their go.
  const scenes = Array.isArray(adScenes) ? adScenes : [];
  if (scenes.length > 0) {
    return scenes.every((s) => s?.approved_at) ? BEATS.BUILD : BEATS.PICTURES;
  }

  /**
   * ⚠️ THE ENTRY CONDITION FOR THE WHOLE CAMPAIGN LADDER.
   *
   * With a product anchored, the open decision is the PICTURE — the job the owner
   * actually named. Without one there is no decision the saved state can see, so say
   * nothing: a null beat renders no block at all, which is the right answer for "what's a
   * good hook for a fitness brand" and every other question that is neither a campaign
   * nor an ad.
   */
  if (!campaignIntent) return activeProductId ? BEATS.CREATIVE : null;

  if (!activeProductId) return BEATS.PRODUCT;

  /**
   * ## ⚠️ BUDGET AND GOAL ARE ONE BEAT, AND THEY USED TO BE THREE
   *
   * The old ladder ran budget-ask, then goal, then budget-price, on the reasoning that
   * every FIGURE is priced for an objective. That is true of the pricing and false of the
   * conversation: "what are you spending and what do you want out of it" is one question
   * a person asks once, and splitting it made Blot ask twice about the same thing on
   * consecutive turns. The owner's note on 2026-09-12: "let's have blot grab budget and
   * goal in one beat, it's simple enough."
   *
   * The pricing still needs both, so it stays inside this rung rather than becoming its
   * own: `consult_budget_assessment` is called with the daily amount AND the objective the
   * moment both exist, which writes budget, objective and the pin together.
   *
   * ⚠️ THE PIN GATE IS LOAD-BEARING FOR THE AUDIT, NOT DECORATION. diagnose_campaign
   * hard-refuses with `no_budget_yet` when no pin is written for this product, so opening
   * the audit without one buys a wasted turn and a refusal the owner has to sit through.
   *
   * ⚠️ ACCEPTED HOLE, NAMED NOT PATCHED: upper-funnel campaigns (Traffic / Awareness /
   * Engagement) have no cost-per-sale projection, so no pin is ever written and they never
   * leave this rung. The block is advisory and says the conversation outranks it, which is
   * the same release every other rung relies on.
   */
  if (!budgetNamed || !goalSettled || !economicsPin) return BEATS.BRIEF;

  /**
   * The audit. Gated on the pin above, so it always has the money line — the sharpest
   * sentence available to a media buyer, and one that does not exist before the pricing.
   *
   * The bounded hold releases it after two of the owner's turns whether or not
   * confirm_campaign_diagnosis ever fired, so a tool the model forgets to call cannot wedge
   * the conversation.
   */
  if (!diagnosisSettled(diagnosis) && !diagnosisHeldTooLong(diagnosis, { userTurnCount })) {
    return BEATS.AUDIT;
  }

  /**
   * ## ⚠️ WHO, THEN WHERE IN THE FUNNEL, AS TWO BEATS
   *
   * Both used to be recorded silently inside the diagnosis, alongside two other fields, on
   * a turn that was already delivering a page read. So the owner never saw either one put
   * to them. The 2026-09-11 note: "nowhere did blot ever mention about awareness, icp, and
   * why angles are used for that specific audience."
   *
   * They are separated because they are genuinely different questions and the second
   * depends on the first. A stay-at-home parent and a parent working nine to five buy the
   * same product for different reasons and are stopped by different things; which of them
   * we are talking to has to be settled before deciding how much they already know.
   */
  if (!icpSettled) return BEATS.ICP;
  if (!awarenessSettled) return BEATS.AWARENESS;

  /**
   * ⚠️ BEFORE THE ANGLES, AND THE ORDER IS THE ARGUMENT. The offer is campaign-WIDE: it is
   * the constant the angles vary against. Decided after them it becomes one of them, which
   * is how three live ads ended up all carrying the same refund line — a variable turned
   * into a constant by accident. It also moves break-even, and break-even is what the
   * angles and the creative are chosen against.
   *
   * ⚠️ FULL PRICE IS A REAL ANSWER, so the rung closes on the DECISION being on record and
   * never on the value being truthy. Most of these businesses should take full price, and
   * a rung gated on a truthy value could never close for them.
   */
  if (!offerSettled) return BEATS.OFFER;

  /**
   * ⚠️ THE ANGLES RUNG HAD NO TERMINAL ARTIFACT, SO IT NEVER ENDED. It opened when the
   * diagnosis settled and closed only when a SCENE appeared — and drafting a scene is the
   * NEXT beat's job, so between the two there was nothing to say the angles were done.
   * Live 2026-09-11: angles proposed at 22:14, 22:17 and 22:18 with nothing on the record.
   * The owner: "seems to be stuck in the angle loop now."
   */
  if (!anglesSettled) return BEATS.ANGLES;
  return BEATS.PICTURES;
}

/**
 * How much reasoning each beat is worth.
 *
 * ⚠️ THIS WAS A BOOLEAN AND THE BOOLEAN WAS MEASURABLY WRONG. Marking angles, pictures and
 * build as "deep" sent all three to the analyzer's `max` tier, and a beat is a PHASE, not a
 * turn: live 2026-09-09 the angles beat held for four consecutive turns, five of seven
 * turns ran at max, and the median turn went from 29s back up to 64s.
 *
 * MID is for the beats whose output is a paragraph of real judgment. DEEP stays reserved
 * for BUILD — the one beat that reasons hard, happens once, and spends money. Everything
 * unlisted is BASE, including PRODUCT: asking which product is a one-line question that
 * was on max effort for months.
 */
const BEAT_EFFORT = {
  [BEATS.CREATIVE]: EFFORT_TIERS.MID,
  [BEATS.BRIEF]: EFFORT_TIERS.MID,
  [BEATS.AUDIT]: EFFORT_TIERS.MID,
  [BEATS.ICP]: EFFORT_TIERS.MID,
  [BEATS.AWARENESS]: EFFORT_TIERS.MID,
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
 * A turn spends most of its wall clock BETWEEN tool calls, reasoning, and there was
 * nothing to say there — so the indicator fell back to a randomly cycling phrase pool
 * ("Wishwashing…"). Measured 2026-09-11: the median turn is 42s and the worst was 488s,
 * about 160 random phrases in a row in front of an owner deciding whether this thing can
 * think. The beat already knows what is being decided, which is exactly what somebody
 * staring at a spinner wants to know.
 *
 * ⚠️ OUR WORDS, NOT THE MODEL'S. Streaming the model's own reasoning was built, shipped
 * and removed — it read as plumbing, naming internal tools mid-sentence.
 */
const BEAT_STATUS = {
  [BEATS.CREATIVE]: "Working out your picture...",
  [BEATS.PRODUCT]: "Checking which product...",
  [BEATS.BRIEF]: "Sizing this to your budget...",
  [BEATS.AUDIT]: "Auditing your account...",
  [BEATS.ICP]: "Working out who to target...",
  [BEATS.AWARENESS]: "Working out where in the funnel...",
  [BEATS.OFFER]: "Working out what an offer would cost you...",
  [BEATS.ANGLES]: "Working out your angles...",
  [BEATS.PICTURES]: "Working out your shots...",
  [BEATS.BUILD]: "Building your campaign...",
  [BEATS.REVIEW]: "Going over your plan...",
};

export function beatStatusLabel(beat) {
  return BEAT_STATUS[beat] || null;
}

export function beatEffort(beat) {
  return BEAT_EFFORT[beat] || EFFORT_TIERS.BASE;
}

/**
 * What makes two angles different, and the one rule that is worth spelling out because
 * models get it wrong in a specific way: they vary the WORDS and believe they have varied
 * the angle.
 */
const ANGLE_DISTINCTNESS_RULE = `Two angles are different when the REASON A PERSON BUYS is different, not when the sentence is. "Cheaper than an agency" and "agency quality at $59" are one angle written twice. Before you propose a set, say each one's reason in four words and check no two match. Two sharp angles beat four blurred ones, so if you only find two real reasons, propose two and say why.`;

/**
 * ⚠️ THE GUIDANCE IS WRITTEN AS A BRIEF, NOT A RULEBOOK. See this file's header. Each
 * block says what this turn is for, what to call, and what ends it. Everything explaining
 * why a rule exists lives in the comment above it, where the model never sees it and it
 * costs nothing.
 */
const BEAT_GUIDANCE = {
  /**
   * ⚠️ [ONE PICTURE, OR A CAMPAIGN] SAID WHERE IT CAN WIN. planningBlocks.js has carried
   * this rule for a while and it is correct. It lost anyway, every turn, because it sits
   * in the system prompt behind ~6,000 tokens of planning guidance while the beat block is
   * stapled to the user's own message. If the two drift, planningBlocks.js is the source.
   */
  [BEATS.CREATIVE]: `They asked for one picture, not a campaign. Nobody here has asked for a campaign.

Recommend the angle and quote the exact words you would put on the image, in one message, then generate on whatever they say back. That is the whole conversation a picture needs.

Leave out the budget, break-even, margin, cost per sale, projected results, the learning phase, which ad account, and their landing page. None of those is an input to a picture, and all of them read as an interrogation to someone who asked you to draw something. If a tool would produce one of those numbers, that is the signal not to call it.`,

  [BEATS.PRODUCT]: `Find out which product this campaign is for, and ask nothing else — everything after this depends on the answer.

Put the ask on its own line with \`@\` in backticks so it renders as a tappable chip.`,

  /**
   * ## ⚠️ ASK FIRST, RECOMMEND WHEN INVITED
   *
   * The old version opened with a recommendation every time, which the owner read as being
   * talked at: "it shouldn't print the recommendations right away, it should ask the user
   * what they want, and also ask if they want a recommendation."
   *
   * That is not the same as asking cold. The offer of a recommendation IS the expertise on
   * display, and it costs one clause. What it avoids is Blot deciding the goal before
   * anyone has said what they want out of this.
   */
  /**
   * ⚠️ THE FIRST REAL THING BLOT EVER SAYS, AND IT MUST NOT BE A TOOL CALL.
   *
   * Live 2026-09-12 the owner said "go ahead and build it" and got "let me pull the
   * product economics and check how the business converts before I size the budget",
   * followed by a priced read of a $59 subscription. Nobody had been asked anything. The
   * planning manual is the other half of that fix — the asking turn now ships none of it
   * (see brief_ask in planningBlocks) — and this is the half the model reads last.
   */
  [BEATS.BRIEF]: `Ask two things and stop. This turn is a question, not work.

**What can they spend a day, and what do they want more of** — sales, signups, traffic, people knowing they exist. Both in one message, and put the question itself in bold so it cannot be skimmed past.

⚠️ CALL NO TOOLS THIS TURN. Not the product catalog, not the budget assessment, not the business model, not the page. You are not sizing anything yet, so there is nothing to ground and nothing to look up. A turn that opens with "let me pull your economics" has already failed: they asked for a campaign and got a status report.

Say nothing about what you are fetching, checking or pricing. No "let me pull", no "let me price this properly", no narration of your own process.

Add one clause offering to pick for them if they would rather, then stop. That offer is the expertise; leading with the recommendation instead is talking at them.

Leave out: break-even, cost per result, margin, the learning phase, their pixel, their page, angles, geo, the offer, ad accounts. Every one of those is either priced for a goal nobody has named or belongs to a later step.`,

  /**
   * They gave a number but no goal yet, so there is nothing honest to price against.
   *
   * ⚠️ consult_business_model LIVES HERE NOW, AND FOR ONE TURN IT LIVED NOWHERE. It was
   * built for the old GOAL rung, whose guidance was its only instruction anywhere in the
   * prompt. Merging that rung into the brief deleted the line, so the tool stayed
   * registered and nothing told Blot to call it — which reopens exactly the defect it
   * was built for: an objective recommended blind. Owner's note from that run, 2026-09-11:
   * "Assumed sales campaign before ever talking about it."
   *
   * On the recommend path only. The asking turn calls no tools, by design.
   */
  brief_half: `They have named a number. You still need the goal before anything can be priced, because every figure here is computed for one.

Pick their number up in a clause, ask what they want more of, and offer to recommend if they would rather you picked. Nothing else this turn.

If they ask you to recommend, call consult_business_model first — it reads what their pixel has actually recorded and what they have run before, which you cannot see otherwise. Then do it properly: one goal, sized to the number they just gave, with the reason in plain words. If it could not see something, say so in a clause rather than reasoning around it. At a small daily budget a sales campaign cannot reach the roughly fifty purchases a week Meta needs before it stops guessing, so say that plainly rather than recommending it and warning about it afterwards. If they name their own, take it without re-arguing.

What they want more of is theirs to say. Which Meta campaign type buys it is yours, so translate out loud and state it — "more signups at $50 a day means a leads campaign, optimised for trial starts" — rather than asking them to ratify a mapping they have no way to check.

When they answer, call set_campaign_goal with what they chose and consult_budget_assessment with the daily amount and that objective.`,

  /**
   * Both halves are on record and the pin is still missing, so this turn exists only to
   * price what they already told you. It should almost never render: the pricing call
   * belongs on the turn they answer.
   */
  brief_price: `The number and the goal are both settled. Price them — call consult_budget_assessment with the daily amount and the objective — and say in one or two lines what that spend actually buys: how many results a week, and whether it clears what Meta needs to learn.

If it falls short, say so once, say what would clear it, and leave the choice with them. It is their money. Do not raise it again on later turns.

Do not re-open the goal. If the budget cannot fund what they chose, the honest options are about the money: spend more, run it knowing it stays limited, or wait.

Then go straight into the audit in the same message. Nothing here needs their approval — they told you the number and the goal, and what it buys is arithmetic, not a proposal. Say what you are about to go and look at, and do it.`,

  /**
   * ⚠️ THE AUDIT IS A READOUT, NOT AN INTERROGATION. It is the one beat that gives before
   * it asks, and if it ever starts reading like an intake question it has failed.
   *
   * The four-way fork on what the account actually holds is the owner's own spec from
   * 2026-09-12. The point of it is that "I found nothing" and "I cannot see anything" are
   * completely different sentences to someone deciding whether to trust this.
   */
  [BEATS.AUDIT]: `Tell them what you are doing before you do it: you are looking at what they have already run before planning anything new. Then call diagnose_campaign and say what came back.

What you found decides how this reads:

No Meta connection — say so plainly. Offer to connect now so you can plan from their own numbers, or to carry on using benchmarks for their category. Their call, and neither answer is wrong.

Connected, nothing run yet — say so, and that you will plan from category benchmarks until they have numbers of their own.

Campaigns you can read — lead with what they actually cost, in their numbers. Their money and their account beats any benchmark.

Campaigns too thin to plan from — say what they spent and what they got, say why that is not enough to steer by, and offer it anyway: if they want you to use one, you will. A gap between two of their own campaigns is usually worth more than either number on its own, so say what it implies.

Settle the pixel here too if it needs mapping. It belongs to this beat, not a later one.

Then ask the single most useful number you do not have, with the arithmetic already on screen so it is a decision and not a form field. Close by calling confirm_campaign_diagnosis with the outcome.

Leave out: angles, hooks, formats, the offer, who their buyer is. Those are the next three beats and all of them get sharper once this is agreed.`,

  audit_answered: `You already delivered the read and they have answered. Do not deliver it again.

Take what they said, record it with confirm_campaign_diagnosis, and move to who these ads are for.`,

  /**
   * ⚠️ THE BEAT THE OWNER ASKED FOR BY NAME. Previously the buyer was recorded silently
   * inside the diagnosis and never spoken aloud, so the one thing every angle derives from
   * was never put to the person who has actually met these customers.
   *
   * This is deliberately the most expansive beat in the ladder. The owner's words: "a stay
   * at home mom and a 9-5 mom think and want different things with different pain points,
   * so blot should surface this in detail."
   */
  [BEATS.ICP]: `Who these ads talk to. Take the room this needs — it is the one beat where more detail is better, because every angle later comes out of it.

Start with what you actually read: say who their landing page is currently written for, in plain words. That is a fact about their site they can check.

Then put two or three specific buyers to them. Not age brackets and not job titles. Two people who buy the same product for different reasons are different buyers, and the difference is what matters: a parent at home all day and a parent working nine to five want different things from the same thing and are stopped by different problems.

For each one, in a few lines: who they are, what they do about this problem today, what stops them buying, and the moment the problem actually bites. Bullets work well here.

Say which one you would pick and why, grounded in what their page and product already point at. Let them take a different one or describe their own in their words.

When they choose, call confirm_campaign_diagnosis with buyer_thesis filled in from what was agreed.`,

  /**
   * ⚠️ AWARENESS IS NOT TARGETABLE ON META AND THE MODEL KEEPS THINKING IT IS. The creative
   * is the targeting. The arithmetic forbids the alternative anyway: a budget that funds
   * one ad set out of the learning phase cannot be split three ways by stage and stay
   * readable. So the agreed stage is a centre of gravity for one cohort, not a filter.
   */
  [BEATS.AWARENESS]: `Where in the funnel these ads land, and what the alternative would cost.

Make the call and show the work. Their budget, their goal, what their past ads cost and who their page is written for all point somewhere — say which of those pushed you, not just the conclusion. At a small budget that is usually people who already know this kind of product exists and are choosing between options, because they are the cheapest to convert.

Then give them the real alternative and its price. Going further up the funnel reaches people who do not know the category yet, which means more volume, cheaper clicks and a longer wait before anything converts, on a budget that may not survive the wait.

Say what these ads will assume the reader already knows, in their words rather than the label. If you use a term like awareness stage, explain it in the same sentence.

One cohort, not one ad set per stage.

Close on the choice, with a price on both sides: "I'd run this at people already comparing options — want that, or push higher and take the longer wait before anything converts?" Then let them pick.

When they pick, call confirm_campaign_diagnosis with awareness.`,

  /**
   * ⚠️ AN OFFER IS A PROMOTION THAT COSTS MARGIN. A free trial is not one: it is how the
   * business already converts, it is already on their page, and proposing it is proposing
   * nothing. Blot spent seven messages debating whether a free trial counted before this
   * sentence existed.
   */
  [BEATS.OFFER]: `Call consult_offer_options first. It prices every option against the same break-even and reads what their page already advertises, so nothing here is your estimate.

Say what you mean by an offer before you propose one, in a clause: a promotion that costs margin. A free trial, a demo or a free quote is not an offer, it is how they already sell.

Then your pick, the one you set aside and why, and what break-even becomes. Quote the figures the tool returned.

Full price is a real answer and often the right one. It costs nothing and most of these businesses should take it.

If their page already runs a promotion, start there and ask whether the ads should carry it. If the tool says a cost is unconfirmed, ask for it in the same message — a break-even resting on a margin nobody stated is a confident number resting on nothing.

When they choose, call confirm_offer with what they picked, the alternative, and their words.`,

  [BEATS.ANGLES]: `Everything is settled now: who this is for, where in the funnel, the offer, the budget, the goal, and what their past ads cost. This is what the ads argue.

Start with how many are worth testing at their budget, and why. More ads split the same money thinner and each one needs enough spend before it tells you anything.

For each angle give three things: which category it is (pain led, benefit led, proof or review led, before and after, objection, comparison), the specific reason this buyer acts on it, and the hook line itself. Every one has to trace back to something real — their page, their reviews, their past results, or something they told you. None of it invented.

${ANGLE_DISTINCTNESS_RULE}

Say which you would test first and why. If they propose their own, weigh it honestly rather than just accepting it.

The offer is a constant across every ad, not one of the things you are varying.

When they agree, call confirm_angles.

Leave out what the ads LOOK like. That is the next beat, it runs through a tool, and a picture you narrate here is not the one that gets drawn.`,

  angles_answered: `You already put the angles to them and they have answered. Do not propose them again.

Act on what they said and call confirm_angles.`,

  /** LEADS campaigns have one plan input the others do not, and it has arrived late in
   * every observed run because nothing named it at the right moment. */
  angles_leads: `This is a leads campaign and nothing on record says where the leads land — their site, or a form inside Facebook. Settle that first, in one line, because it changes what every ad asks for.

Then the angles.`,

  pictures_undrafted: `The angles are agreed. Now what each ad actually shows.

One beat: stage a shot for every angle they agreed, in one pass, by calling propose_ad_scenes. Then say what each one shows in plain language, one line per ad, and be clear nothing has been drawn yet.`,

  [BEATS.PICTURES]: `The shots are drafted and saved. The open question is whether they are right.

If they have not seen them yet, say what each one is in plain language, one line per ad, make clear nothing has been generated, and ask. If they have already answered, act on the answer rather than describing the shots again.

When they approve, call confirm_ad_scenes.`,

  pictures_answered: `They have answered on the pictures. Do not describe the shots again and do not ask twice.

Act on what they said, call confirm_ad_scenes, and move on.`,

  /**
   * ⚠️ THE MOMENT THAT DID NOT EXIST. Everything was agreed one rung at a time and then
   * built, with no point where the whole strategy was on screen. The owner asked for this
   * directly: "show everything we found and decided on, no strategy in play yet, so users
   * still have time to change."
   *
   * Prose, not a card, also by request. A card reads as a form to approve; this is meant to
   * read as a plan a person wrote.
   */
  [BEATS.BUILD]: `Everything is agreed and nothing is built yet. This is their last look before you spend anything, and they should know that.

Write the whole plan back to them in prose, formatted so it is easy to scan but not as a card: the budget and the goal, what the audit turned up, who this is for, where in the funnel, the offer, each angle and what it argues, and what each ad shows.

Then the bet, in one sentence — why you think this wins. And what would make you kill it.

Nothing here is new. Everything in it is something they already agreed, so keep it tight.

Ask them to read it and say go. When they do, call build_campaign once.`,

  build_go: `They said go. Call build_campaign once, then say what happens next in a sentence or two.`,

  [BEATS.REVIEW]: `The plan is built and on screen. Answer what they ask about it, and make changes through the plan tools so they land on the brief.`,
};

/**
 * The one question that earns the audit beat its keep, forked on objective.
 *
 * Half the avatar is service businesses, where cost per lead is a made-up number without a
 * close rate. Asked abstractly at goal time it is admin; asked here, with the arithmetic
 * already rendered, it is the moment the account is earned.
 */
const AUDIT_QUESTION = {
  LEADS: `Ask what a lead is actually worth to them — their close rate, or roughly what share of leads become customers. Put the arithmetic on both sides before you ask: at one close rate this budget prints money, at another it is underwater, and the number decides which. Cost per lead alone tells them nothing and you should say so. If they do not know, record that and steer by cost per lead until they do, without stalling the campaign.`,

  DEFAULT: `Ask whether they have run this product before and what it actually cost them per sale. Your projection is a category estimate and one real reported number beats it — say that, and pass it as actual_cpa_cents when they give it. If they have never run it, say this is the first read and the estimate is what you have. Do not stall the campaign on it.`,
};

/**
 * The buyer thesis restated where the angles are written, with the derivation rule.
 *
 * ## ⚠️ WHY THIS BLOCK IS THE POINT
 *
 * More input does not by itself produce reasoning. Blot went straight from a budget to
 * "here are two angles" with no moment in between where it decided anything about the
 * person it was writing to, so the angles were better-fed improvisation.
 *
 * The thesis is that missing moment, and it works because it is STRUCTURED: a model that
 * has had to name what the buyer does today, believes, is stuck on and is triggered by
 * cannot fall back on paraphrasing a value proposition. Each angle then attacks ONE of the
 * four, which is what makes two angles genuinely different rather than differently worded.
 */
function anglesThesisClause(diagnosis) {
  const t = diagnosis?.buyer_thesis;
  /**
   * ⚠️ NO THESIS IS NOT A REASON TO SAY NOTHING ABOUT THE BUYER. This returned "" and the
   * angles beat then ran with no guidance about the person at all. The bounded hold can
   * release the earlier rungs without confirm_campaign_diagnosis ever firing, and on
   * 2026-09-11 it did not fire: Blot proposed angles without a word about who they were
   * for. So the empty case gets the louder instruction, not the quieter one.
   */
  if (!t) {
    return [
      "[THE BUYER — not on record, and the angles cannot be written without it]",
      "Say in one line who you are writing to and what they currently do or believe about"
      + " this problem, derived from the page you read and the product. Say it as your read"
      + " and invite the correction. Then propose the angles off it, naming which part of"
      + " that read each one attacks. One line, in this message — not a new turn.",
    ].join("\n");
  }
  const agreed = diagnosisWasAgreed(diagnosis);
  return [
    "[THE BUYER — agreed, and what every angle comes from]",
    t.does_today ? `Does today: ${t.does_today}` : "",
    t.believes ? `Believes (wrongly): ${t.believes}` : "",
    t.friction ? `Stuck on: ${t.friction}` : "",
    t.trigger ? `Notices it when: ${t.trigger}` : "",
    agreed ? "They have seen this and it stands." : "This was your read and they never confirmed it — use it, but do not say they agreed.",
    /**
     * ⚠️ STATE IT, NEVER REFER TO IT. Live 2026-09-12 Blot opened the angles with "based on
     * the buyer thesis we just aligned on" and nothing about the buyer had been said out
     * loud at any point. A reference to reasoning the owner cannot see asserts an agreement
     * that never happened AND hides the one thing they could have corrected.
     */
    "Say the buyer out loud in one line before the angles, in their terms. Never refer to"
    + " it without stating it — they cannot correct what they cannot read.",
    "Each angle attacks exactly one of the four above, and no two attack the same one. Name"
    + " which when you propose it. An angle that maps to none of them is a feature restated"
    + " as a headline.",
  ].filter(Boolean).join("\n");
}

function anglesAwarenessClause(diagnosis) {
  if (!diagnosis?.awareness) {
    return "AWARENESS: nothing is settled, so say in the same breath what these ads assume"
      + " the reader already knows. Use their words, not the label.";
  }
  const agreed = diagnosisWasAgreed(diagnosis);
  return [
    `AWARENESS: these ads are written for someone who is ${diagnosis.awareness}.`,
    agreed ? "Settled — do not reopen it." : "That was your proposal and they never answered. Write to it, but do not say they agreed.",
    "It is the centre of gravity for one cohort, not a filter and not an ad set. A spread of"
    + " stages across the angles is legitimate and often sharper; a separate ad set per stage"
    + " is not, because this budget funds one ad set out of the learning phase.",
  ].join("\n");
}

/** Everything the angles need, in reading order: derived from, then said as. */
function anglesClauses(diagnosis) {
  return [anglesThesisClause(diagnosis), anglesAwarenessClause(diagnosis)].filter(Boolean);
}

/**
 * ## ⚠️ THIS REPLACED A RULE THAT BANNED THE CONNECTIVE TISSUE
 *
 * The old version ended "No recap of what they just said, no restating decisions already
 * on record" — written to stop padding, and it worked. It also deleted every sentence that
 * would join one turn to the last, because acknowledging a decision that just landed IS
 * restating a decision on record. Sitting at the tail of the prompt, it beat everything
 * above it.
 *
 * So the two halves are stated together rather than one banning the other: pick up where
 * they left off, say where you are going, and keep it short. The anti-template line is
 * there because the first fix produced "Got it. Next up:" on six consecutive turns.
 */
const BEAT_FLOW = `Talk like a person who has been in this conversation the whole time. Open by picking up what they just decided, in a clause and in your own words, then get on with this step. Close by saying what comes next so they always know where they are.

Vary it. If your last message opened with an acknowledgement, open this one differently. Never reuse a stock phrase like "got it" or "perfect" two turns running, and do not label the parts of your reply.

Name things, do not gesture at them. When you say what you are about to do, say which thing you are doing it to: their product's landing page rather than "the page", the campaigns already on their ad account rather than "your history", the product by its name rather than "the product". A bare "the page" makes them work out which page you mean, and they have several.

Keep it short. A few sentences for most steps. Take more room when you are genuinely delivering findings — the audit, the buyer, the angles, the final read — and less everywhere else. Say a thing once. Do not re-argue a decision they have already made, and do not list the paths you are not taking.

Ask only what this step is for, and nothing from a later one. The damage is never two halves of the same question, it is a turn that asks about the budget and the pixel and the geo at once.

You are the professional here, so close on the next thing rather than on a request for approval. The calls that are yours — the objective, the structure, where in the funnel this lands, the event, the geo, how many ads the budget can read — get stated with their reason and moved past. Never end with "does that sound right?", "does that work for you?" or "sound good?". If a bare no would not change what you do next, it was not a question. When the decision genuinely is theirs, ask it properly: name the options and what each one costs them.

If they ask you something, answer it properly first, in your own words, with your real recommendation and the reasoning. Then finish this step. Their question always outranks the step you are on, and being asked to think is the job rather than an obstacle to it.`;

/**
 * Where this turn sits on the path, what just closed, and what comes next.
 *
 * ⚠️ THE MODEL CANNOT INFER THIS RELIABLY. It has the transcript, but it also has several
 * thousand tokens of other instructions, and reconstructing "the budget closed last turn"
 * from prose loses to whichever block shouts loudest. Handing it the two labels costs
 * about fifteen tokens and is the difference between a conversation and a sequence of
 * unrelated questions.
 */
function continuityLine(beat) {
  const i = PATH.findIndex(([b]) => b === beat);
  if (i < 0) return null;
  const [, label] = PATH[i];
  const done = i > 0 ? PATH[i - 1][1] : null;
  const next = i < PATH.length - 1 ? PATH[i + 1][1] : null;
  return [
    `Step ${i + 1} of ${PATH.length} — ${label}.`,
    done ? `Just settled: ${done}.` : null,
    next ? `After this: ${next}.` : "This is the last step before anything gets built.",
  ].filter(Boolean).join(" ");
}

/**
 * Render the beat as a block for the TAIL of the turn, beside the plan structure.
 *
 * Tail, not the system prompt, for the reason the plan-state block already sits there:
 * this competes with several thousand tokens of "ask about X" read much earlier, and
 * recency is the only edge it has.
 *
 * @param {string} beat — from resolveCampaignBeat
 * @param {Object} [opts]
 * @param {string|null} [opts.objective] as the pin normalizes it ("LEADS") or Meta's own
 *   form ("OUTCOME_LEADS"); both accepted.
 * @returns {string} "" when there is nothing useful to say. MANAGING has its own
 *   discipline block, and an unknown beat should stay silent rather than invent a topic.
 */
export function renderBeatBlock(beat, {
  objective = null, diagnosis = null, adScenes = [], ownerAffirmed = false,
  budgetNamed = false,
  /** Both halves of the brief are on record, so this visit is the pricing one. */
  goalSettled = false,
  /**
   * ⚠️ THE NUMBER, NOT JUST THE FACT THAT THERE IS ONE. "They have already named it" with
   * no figure leaves Blot nothing to restate, and live 2026-09-12 it asked for the budget
   * again one sentence after the owner agreed an objective.
   */
  budgetDisplay = null,
} = {}) {
  const isLeads = typeof objective === "string"
    && objective.replace(/^OUTCOME_/, "").toUpperCase() === "LEADS";

  let key = beat;
  const extra = [];

  /**
   * The brief is reached three ways and they are different turns: nothing named, a
   * number but no goal, or both with no pin yet. Handing the asking guidance to a turn
   * that already has the number is what asked for it twice.
   */
  if (beat === BEATS.BRIEF && budgetNamed) key = goalSettled ? "brief_price" : "brief_half";

  if (beat === BEATS.AUDIT) {
    // Proposed but unanswered means they are reading it right now. Anything else means
    // this is the turn to deliver it.
    if (diagnosis?.proposed_at && !diagnosisSettled(diagnosis)) key = "audit_answered";
    else extra.push(isLeads ? AUDIT_QUESTION.LEADS : AUDIT_QUESTION.DEFAULT);
  }

  if (beat === BEATS.ANGLES) {
    // The destination precondition only fires when the audit did NOT already settle it.
    // Asking a second time is the double-ask this variant exists to kill.
    if (isLeads && !diagnosis?.lead_destination) key = "angles_leads";
    /**
     * ⚠️ AN AFFIRMATION OUTRANKS THE DESTINATION ASK. If they just said yes to the angles,
     * the thing to do is record them — going back to the lead-destination question at that
     * moment is what makes the rung feel like it looped.
     */
    if (ownerAffirmed) key = "angles_answered";
    extra.push(...anglesClauses(diagnosis));
  }

  /**
   * ⚠️ THIS RUNG OPENS BEFORE ANY SHOT EXISTS. It used to be reachable only once a scene
   * had been drafted, so its guidance could assume there were pictures to talk about. Now
   * that the angles have a terminal artifact, the beat advances the moment they settle —
   * and the first thing to do is draft, not review.
   */
  if (beat === BEATS.PICTURES && (!Array.isArray(adScenes) || adScenes.length === 0)) {
    key = "pictures_undrafted";
  } else if (beat === BEATS.PICTURES && ownerAffirmed) {
    // Without this the rung only knows how to PUT the shots to them, so it puts them
    // again — which is how one approval became three exchanges live on 2026-09-12.
    key = "pictures_answered";
  }

  // The brief has been read and they said go, so this turn builds rather than presents.
  if (beat === BEATS.BUILD && ownerAffirmed) key = "build_go";

  if (budgetDisplay && (beat === BEATS.BRIEF || beat === BEATS.AUDIT)) {
    extra.push(
      `Their budget is ${budgetDisplay} a day and it is already on record. Use that number,`
      + " do not ask for it, and do not ask them to confirm it. If something moved and it"
      + " needs re-pricing, re-price it and say what it now buys.",
    );
  }

  const guidance = BEAT_GUIDANCE[key];
  if (!guidance) return "";

  return [
    `[THIS TURN — ${beat}]`,
    continuityLine(beat),
    guidance,
    ...extra,
    BEAT_FLOW,
    "This is where the saved state says you are. If the conversation has already moved past it, follow the conversation — this is a read, not a gate.",
  ].filter(Boolean).join("\n");
}

export const __test__ = { BEAT_GUIDANCE, BEAT_EFFORT, PATH, continuityLine };
