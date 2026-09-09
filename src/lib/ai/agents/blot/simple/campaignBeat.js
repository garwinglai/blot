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
 * the tail naming the single open decision. The second half — scoping PLANNING_BLOCK
 * itself down to the live beat — waits until the beat LIST is settled, because the
 * strategy work will add beats (funnel diagnosis, awareness) and reorder these.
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

export const BEATS = Object.freeze({
  PRODUCT: "product",
  BUDGET: "budget",
  ANGLES: "angles",
  PICTURES: "pictures",
  BUILD: "build",
  REVIEW: "review",
  MANAGING: "managing",
});

/**
 * @param {Object} s
 * @param {string} [s.mode]                 effective turn mode
 * @param {boolean} [s.hasCampaignContext]  a live campaign is in scope
 * @param {string|null} [s.activeProductId] conversation.metadata.active_product_id
 * @param {Object|null} [s.economicsPin]    conversation.metadata.economics_pin
 * @param {Array} [s.adScenes]              readApprovedScenes(conversation)
 * @param {string|null} [s.activePlanId]
 * @returns {string} one of BEATS
 */
export function resolveCampaignBeat({
  mode,
  hasCampaignContext = false,
  activeProductId = null,
  economicsPin = null,
  adScenes = [],
  activePlanId = null,
} = {}) {
  if (mode === "analyze" || hasCampaignContext) return BEATS.MANAGING;
  if (activePlanId) return BEATS.REVIEW;

  // Scenes outrank the earlier rungs: once a shot exists the conversation is past
  // product and budget whatever those fields say, and a half-approved set is the
  // picture beat even though some ads already have their go.
  const scenes = Array.isArray(adScenes) ? adScenes : [];
  if (scenes.length > 0) {
    return scenes.every((s) => s?.approved_at) ? BEATS.BUILD : BEATS.PICTURES;
  }

  if (!activeProductId) return BEATS.PRODUCT;
  if (!economicsPin) return BEATS.BUDGET;
  return BEATS.ANGLES;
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
  [BEATS.ANGLES]: EFFORT_TIERS.MID,
  [BEATS.PICTURES]: EFFORT_TIERS.MID,
  [BEATS.BUILD]: EFFORT_TIERS.DEEP,
};

export function beatEffort(beat) {
  return BEAT_EFFORT[beat] || EFFORT_TIERS.BASE;
}

// One beat, one open decision, and an explicit line about what does NOT belong in
// this message. The "not yet" half is the load-bearing half: naming the next topic
// is what stops it being folded into this one.
const BEAT_GUIDANCE = {
  [BEATS.PRODUCT]: `Nothing is anchored yet, so the ONE open question is which product this campaign is for. Ask that and only that. Put the ask on its own line with \`@\` in backticks so it renders as a tappable chip.
NOT THIS TURN: budget, audience, angles, creative, geo, offer. Every one of them depends on this answer, so asking now means asking again.`,

  [BEATS.BUDGET]: `The product is settled. The ONE open decision is the daily budget. Ground it first, then put a single thing to the user: your recommended number with the range quoted verbatim, what it buys, and a request to confirm it or name their own.
NOT THIS TURN: angles, hooks, creative, formats, pictures, offers, geo.
If they have ALREADY named a number or told you to pick, this beat is finished — say what it buys and move on. Do not re-open a budget you have already agreed; asking twice is what makes a user repeat themselves.`,

  [BEATS.ANGLES]: `Product and budget are settled. The ONE open decision is what the ads ARGUE — the distinct buyer reasons worth testing and the specific hook line for each. Propose them, say why each earns its place, then stop for the user's read.
NOT THIS TURN: what the ads LOOK like. Do not sketch scenes, layouts, backgrounds or compositions — that is the next beat, it runs through a tool, and a picture you narrate here is not the one that gets drawn.`,

  // Same beat, plus the one plan input that keeps arriving too late. See
  // LEADS_DESTINATION_FIRST below.
  angles_leads: `Product and budget are settled, and this is a LEADS campaign.

⚠️ BEFORE THE ANGLES: has the user told you WHERE LEADS ARE CAPTURED — their website, or a Meta Instant Form? If they have not, that question is this turn and the angles wait for the next one. It is a plan input, not a creative one, and it changes what the ads point at. Ask it, recommend one with a one-line why, and stop.
Live 2026-09-09 it was asked AFTER three shots had already been drafted, so the pictures were drawn without knowing where the ad even sends people, and the run before that it landed after the angles were locked. It drifts later every time it is not named here.

If they HAVE already chosen, this is settled — do not ask again. The ONE open decision is then what the ads ARGUE: the distinct buyer reasons worth testing and the specific hook line for each. Propose them, say why each earns its place, then stop for the user's read.
NOT THIS TURN: what the ads LOOK like. Do not sketch scenes, layouts, backgrounds or compositions — that is the next beat, it runs through a tool, and a picture you narrate here is not the one that gets drawn.`,

  // ⚠️ Deliberately does NOT name a tool. renderAdScenesBlock owns the routing here
  // (confirm on a go, revise on a change, neither on an unrelated message) and it
  // ships in the same prompt. Two blocks giving the same instruction in different
  // words is how one of them starts getting followed instead of the other.
  [BEATS.PICTURES]: `The angles are agreed and the shots are drafted and saved. The ONE open decision is whether these pictures are right, so the user is either reading them for the first time or has just answered. If they have not seen them yet, say what each one IS in plain language, one line per ad, be clear that nothing has been generated, and ask. If they have already answered, act on their answer rather than describing the shots a second time.
NOT THIS TURN: re-opening the angles, the budget or the ad count.`,

  [BEATS.BUILD]: `Every shot is approved. Nothing is open except the user's go, and then build_campaign ONCE.
NOT THIS TURN: re-opening the budget, the angles or the pictures. They are settled and re-litigating them here reads as not having listened.`,

  [BEATS.REVIEW]: `The plan is built and on screen. Answer what the user asks about it, and make changes through the plan tools so they land on the brief.
NOT THIS TURN: starting a second campaign in this thread, or rebuilding this one from scratch.`,
};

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
export function renderBeatBlock(beat, { objective = null } = {}) {
  const isLeads = typeof objective === "string"
    && objective.replace(/^OUTCOME_/, "").toUpperCase() === "LEADS";
  const key = beat === BEATS.ANGLES && isLeads ? "angles_leads" : beat;
  const guidance = BEAT_GUIDANCE[key];
  if (!guidance) return "";
  return [
    `[THIS TURN — ${beat}]`,
    "Advance ONE beat and hand back. Ask at most one question in this message.",
    guidance,
    "This is where the saved state says you are. If the conversation has already moved past it, follow the conversation — this is a read, not a gate.",
  ].join("\n");
}

export const __test__ = { BEAT_GUIDANCE, BEAT_EFFORT };
