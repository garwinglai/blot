/**
 * The work a campaign turn does before Blot writes a word.
 *
 * Research runs here, on the server, not as a tool the chat model decides to call: the
 * strategy is written by a stronger model than the one that would be holding the tool,
 * and the owner shouldn't wait on a model choosing to look. So when the owner's message
 * completes the intake, every source is read and saved before the turn's model is even
 * picked, and that same turn can write the strategy.
 *
 * On a turn where research found something missing, it reads again, so a margin saved
 * in the products panel is in front of Blot when the owner says done. And the owner's
 * go on a strategy is recorded here too, so the step closes on their word rather than on
 * a tool the model may not call.
 */
import { normalizeSaid, lastUserText, ownerSaidGo } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { mergeConversationKey } from "./mergeConversationKey";
import { extractIntake } from "./intake/extractIntake";
import { intakeComplete } from "./intake/verifyIntake";
import { gatherResearch } from "./research/gatherResearch";
import { defaultReaders } from "./research/researchReaders";
import { readProductCheck, productCheckOpen } from "./research/productCheck";
import { checkProduct } from "./productStep";
import { readResearch, hasOpenGaps, mergeIntake, settleLeadDestination, persistResearch, markContinuedWithout, refreshSharedCreatives, CONTINUE_WITHOUT_TEXT } from "./research/researchRecord";
import { readStrategyRecord } from "./strategy/strategyRecord";
import { readAnglesRecord, currentAngles, anglesAgreed, markAnglesAgreed, ANGLES_GO_LABEL } from "./angles/anglesRecord";
import { readAnglePickRecord, currentAngleOptions, anglePickSettled, markAnglesChosen, saidBlotPicks } from "./angles/anglePickRecord";
import { readOfferRecord, offerSettled, persistOffer, saidNoOffer, NO_OFFER_TEXTS } from "./offer/offerRecord";
import { extractOffer } from "./offer/extractOffer";
import { readCreativesRecord, creativesSettled, persistCreatives, saidNoCreatives, NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT } from "./creatives/creativesRecord";
import { extractCreativeUses } from "./creatives/extractCreativeUses";
import { readCampaignRecords, CAMPAIGN_RECORD_KEYS } from "./campaignRecords";
import { ownerToldUsSomething, ownerClaimsAFix, factsThatMoved, withLifetimeGap } from "./research/ownerUpdate";
import { PHASES } from "./phase";
import { saveProductFacts } from "./research/saveProductFacts";

const GO_AHEAD = /\b(continue|carry on|keep going|go ahead|proceed|move on|skip (it|that|this|them)|just build|build it|you can generate|generate (it|them)|lets (go|do it|test))\b/;

/**
 * The named ways out that belong to OTHER steps.
 *
 * ⚠️ NAMED, NOT SHAPED. The offer step's way out is "Continue without an offer" and the
 * product step's can be "Continue without a website link" — both begin the same way and
 * only the second means "skip what you asked me". So other steps are excluded by their own
 * constants rather than by how their words look.
 */
const ELSEWHERE = new Set([...NO_OFFER_TEXTS, NO_CREATIVES_TEXT, SKIP_CREATIVES_TEXT].map(normalizeSaid));

/**
 * Their reply is another step's answer, word for word.
 *
 * ⚠️⚠️ TWO WRITERS SET `continued_without_at` AND ONLY ONE WAS GUARDED. `ownerWentAhead`
 * reads the tabs off the previous message, which holds only while that message rendered
 * one; the second writer does not consult it at all and fires on `verified.continue_without`,
 * the MODEL's read of the sentence. "Continue without an offer" is a sentence that says
 * "continue without", so the extractor sets the flag and the gaps close.
 *
 * Measured 2026-09-25, harness runs 8a44a9e7 and 4541cb6a: the owner tapped the offer step's
 * way out and `customer_lifetime` and `lead_value` both came back `asked_at: null` with
 * `continued_without_at` set — never put to them, and `questions_unasked` false, so even the
 * net that exists to say "these were never asked" believed they had been. The plan was then
 * priced with no customer lifetime and no lead value, the two numbers this flow is forbidden
 * from guessing.
 */
const anotherStepsAnswer = (transcript) => {
  const said = normalizeSaid(lastUserText(transcript));
  return Boolean(said) && ELSEWHERE.has(said);
};
const HOLD = /\b(don ?t|not|no|wait|stop|hold|before|until|yet)\b|\d/;

/**
 * The owner going ahead without what's missing: the button, their own words for it, or a
 * plain yes to a message that offered the button. A number in the reply is an answer, not
 * a wave-through, so it goes to the extraction instead.
 */
export function ownerWentAhead(transcript) {
  const said = normalizeSaid(lastUserText(transcript));
  if (!said) return false;

  // The tap itself always counts, wherever it is typed. It is an exact string and it
  // means one thing.
  if (said === normalizeSaid(CONTINUE_WITHOUT_TEXT)) return true;
  if (HOLD.test(said)) return false;

  /**
   * ⚠️ AND EVERYTHING LOOSER ONLY IN REPLY TO THE MESSAGE THAT OFFERED IT. `GO_AHEAD`
   * matches the bare word "continue", and the offer step's own tab reads "Continue without
   * an offer" — four words, one of them "continue" — so tapping it ALSO told the research
   * step the owner had gone ahead without the questions it had not asked yet.
   *
   * Measured 2026-09-23 across three accounts in one harness run: the owner tapped the
   * offer tab and `lead_value` — how many leads become paying customers, the number the
   * whole plan is priced against — was marked "gone ahead without" 12 seconds later,
   * having never been put to them. `questions_unasked` stayed false, so even the net that
   * exists to say "these were never asked, ask them now" believed they had been.
   *
   * The same collision closes the economics questions when an owner taps "Continue without
   * these" at the PRODUCT step, which is a different step wearing the same words.
   *
   * So a loose reading only counts as an answer to the message that actually offered the
   * way out. Anything else is a reply to a different question.
   */
  const offered = [...(transcript || [])].reverse().find((m) => m?.role === "assistant")?.content || "";
  const tabs = [...offered.matchAll(/\]\(\/action\/say\?text=([^)]+)\)/g)]
    .map((m) => { try { return normalizeSaid(decodeURIComponent(m[1])); } catch { return ""; } });

  /**
   * ⚠️⚠️ AND THE WORDS BELONG TO THAT STEP WHETHER OR NOT IT RENDERED ITS TAB.
   *
   * The guard below reads the tabs off the PREVIOUS message, so it only holds when that
   * message actually carried one. Blot forgetting the tab is not hypothetical — it is a
   * graded failure of its own ("reply without the tab it needed") — and when it happens
   * the owner types the words anyway, `tabs` is empty, the guard goes inert, and GO_AHEAD
   * matches the bare "continue" in "continue without an offer". The 2026-09-23 fix was
   * live and still let this through.
   *
   * Measured 2026-09-25, harness run 8a44a9e7: the offer message lost its tab, the owner
   * typed "Continue without an offer", and `customer_lifetime` and `lead_value` were both
   * marked gone-ahead-without — `asked_at: null` on both, so neither had ever been put to
   * them. The campaign was then priced with no lifetime value and no lead value at all.
   *
   * Same doctrine as `elsewhere` itself, moved one step earlier: a step's way out is
   * recognised by its own constant, not by how the sentence looks. Deliberately NOT a
   * shape test — "Continue without a website link" is the product step's and DOES mean
   * this, which is why only the named constants count.
   */
  if (anotherStepsAnswer(transcript)) return false;

  const ourTab = tabs.some((t) => !ELSEWHERE.has(t));
  // Every way out on offer belongs to another step, so this reply is that step's answer.
  // A message offering none is still this one's to read: the questions can be waved
  // through in the owner's own words, and a step that only accepts its own button is a
  // step that can ask forever.
  if (tabs.length && !ourTab) return false;

  if (said.split(" ").length <= 8 && GO_AHEAD.test(said)) return true;
  return ourTab && ownerSaidGo(transcript);
}

/** "done" is what the gaps message asks for once they've fixed what they want to. */
const ownerSaidDone = (transcript) => {
  const said = normalizeSaid(lastUserText(transcript));
  return /^(ok |okay |all )?done\b/.test(said) && said.split(" ").length <= 6 && !HOLD.test(said);
};

/**
 * How many times Blot has already spoken in this conversation.
 *
 * ⚠️ A STEP GATED ON A READ CAN LOOP, AND THIS IS WHAT MAKES THE LOOP VISIBLE. Live
 * 2026-09-21: the owner typed "signsup", the intake read came back "signups", the goal
 * failed a verbatim check and was dropped, so `intakeComplete` stayed false and the step
 * re-asked — three turns, nothing recorded, no error anywhere, and the owner watching Blot
 * ask the same thing in different words. Loosening the check fixes that case; only a
 * count bounds the next one. A read that cannot be verified is a fact about the
 * conversation, so the brief is told and asks plainly instead of guessing again.
 */
const timesAsked = (transcript) => (transcript || []).filter((m) => m?.role === "assistant").length;

async function advanceResearch({ io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, loadProduct, saveFacts, nowIso }) {
  if (saved && ownerWentAhead(transcript)) {
    await markContinuedWithout({ ...io, nowIso });
    return { gathered: false, wentAheadOn: "questions" };
  }
  // Before research, the product step: its details are asked on their own, first.
  const check = saved ? null : readProductCheck(io.conversation, { productId });
  const skippedProduct = productCheckOpen(check) && ownerWentAhead(transcript);
  const verified = skippedProduct ? {} : await extract({ transcript, productTitle, meter });
  const intake = mergeIntake(saved?.intake ?? check?.intake, verified, { currency });
  if (!intakeComplete(intake)) {
    // Asked at least once and still unreadable: say so, rather than asking again as if
    // for the first time.
    return { gathered: false, intake, intakeUnread: timesAsked(transcript) > 0 };
  }

  let product = null;
  if (saved) {
    const { saved: wrote = [] } = (await saveFacts({ supabase: io.supabase, userId: io.userId, productId, gaps: saved.gaps, verified })) || {};
    /**
     * ⚠️ NOTHING NEW, NO RE-READ. The full research read (Meta reads, the page, a Sonnet
     * pricing call) used to run on every message in this step, so "what does LTV mean?"
     * paid seconds of it before Blot could answer. Same gate the review step has: re-read
     * when a fact was saved, the intake moved, or they say they fixed something or are
     * done — the last two because a fix made outside the chat (a page link, a pixel) only
     * shows up through the read.
     */
    const nothingNew = !wrote.length && JSON.stringify(intake) === JSON.stringify(saved.intake)
      && !verified.continue_without && !ownerSaidDone(transcript) && !ownerClaimsAFix(lastUserText(transcript));
    if (nothingNew) return { gathered: false, intake: saved.intake };
  } else {
    const wentAhead = skippedProduct || Boolean(check && (verified.continue_without || ownerSaidDone(transcript)));
    product = await checkProduct({ io, check, productId, intake, verified, wentAhead, emitSSE, loadProduct, saveFacts, nowIso });
    if (productCheckOpen(product.check)) return { gathered: false, intake: product.intake, closedGaps: product.closedGaps };
  }
  const { out, closedGaps, intake: settled } = await readAgain({ io, saved, productId, productTitle, intake: product?.intake || intake, gatherArgs, emitSSE, gather, nowIso });
  // Saved and re-read first, so an answer sent with "skip the rest" still counts. Going
  // ahead covers what they were asked, not a gap this read has only just found.
  const asked = new Set((saved?.gaps || []).map((g) => g.id));
  // ⚠️ AND NOT WHEN THEY ANSWERED A DIFFERENT STEP. `verified.continue_without` is the
  // model's read of the sentence, and "Continue without an offer" is a sentence that says
  // "continue without" — so the offer step's way out closed the research questions. Same
  // guard as ownerWentAhead, because this writer sets the same field.
  if (saved && !anotherStepsAnswer(transcript) && (verified.continue_without || ownerSaidDone(transcript)) && out.gaps.every((g) => asked.has(g.id))) {
    await markContinuedWithout({ ...io, nowIso });
  }
  return { gathered: true, intake: settled, closedGaps: saved ? closedGaps : product.closedGaps };
}

async function readAgain({ io, saved, productId, productTitle, intake, gatherArgs, emitSSE, gather, nowIso }) {
  const { supabase, userId, conversation } = io;
  try {
    emitSSE?.({ type: "thinking", step: saved ? "Checking what you fixed..." : "Researching your business..." });
  } catch { /* the stream may already be closed */ }
  const out = await gather({ supabase, userId, conversation, productId, productTitle, intake, emitSSE, ...gatherArgs });
  // Sequential on purpose: two writes to the same metadata row at once lose one key.
  if (Object.keys(out.cacheUpdates || {}).length) {
    await mergeConversationKey({ ...io, key: "strategist_cache", mutate: (existing) => ({ ...(existing || {}), ...out.cacheUpdates }) });
  }
  // Where a lead campaign's leads go, settled from what research just read rather than
  // asked: a product with a website link sends people there, one without uses a form.
  // Re-derived on every read, so adding the link during the product step moves it.
  const settled = settleLeadDestination(intake, out.sections);
  const productCheck = readProductCheck(conversation, { productId });
  const productSkipped = productCheck?.continued_without_at ? productCheck.gaps.map(({ id, label }) => ({ id, label })) : [];
  await persistResearch({ ...io, productId, intake: settled, sections: out.sections, gaps: out.gaps, blindTo: out.blindTo, productSkipped, nowIso });
  const stillOpen = new Set(out.gaps.map((g) => g.id));
  return { out, intake: settled, closedGaps: (saved?.gaps || []).filter((g) => !stillOpen.has(g.id)).map((g) => g.label) };
}

/**
 * A fact the owner states after the questions are behind them, saved and read again so what
 * happens next is priced on it.
 *
 * Two moments use this and they are the same work. Before the build: a question they went ahead
 * without, answered while Blot is still writing ("my LTV is about 3 months"). After it: a number
 * they are correcting on a campaign that already exists ("a third of them close, not a tenth").
 *
 * ⚠️ THE PRODUCT'S OWN ECONOMICS ARE NOT WRITTEN HERE AND MUST NOT BE. `saveFacts` writes only
 * for a gap that was actually ASKED, which is what stops a margin nobody questioned being
 * overwritten by a loose read of a sentence that happened to contain a percentage. A margin or a
 * price the owner is correcting goes through `save_product_details`, which asks for their yes
 * first — their data, their say. What this records is the campaign's own half: the close rate,
 * what a result is worth, what one costs them today.
 */
async function readOwnerFacts({ io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, saveFacts, nowIso, lateLifetime = false }) {
  const verified = await extract({ transcript, productTitle, meter });
  // Past the build the gap list can already be empty, and retention has no other way in. See
  // withLifetimeGap for the turn where a corrected number reached the reply but not the record.
  const gaps = lateLifetime ? withLifetimeGap(saved.gaps, verified) : saved.gaps;
  const { saved: wrote = [] } = (await saveFacts({ supabase: io.supabase, userId: io.userId, productId, gaps, verified })) || {};
  const intake = mergeIntake(saved.intake, verified, { currency });
  const moved = factsThatMoved(saved.intake, intake);
  if (!wrote.length && !moved.length) return { gathered: false };
  const { closedGaps } = await readAgain({ io, saved, productId, productTitle, intake, gatherArgs, emitSSE, gather, nowIso });
  return { gathered: true, intake, closedGaps, moved };
}

/**
 * The review step: the draft is built and sitting beside them, and they have come back with
 * something. Owner call 2026-09-23 — when they tell Blot what they changed or a number they have
 * since worked out, Blot reviews what the plan rests on and updates it where the new information
 * moves the settings, the strategy or the goal.
 *
 * ⚠️ IT IS ITS OWN BRANCH AND TAKES NOTHING ELSE. The steps above it all closed before the build;
 * reaching this turn through them would have worked only by their guards happening to hold, which
 * is a bandage waiting for one of those guards to change for its own reasons.
 *
 * ⚠️ AND IT IS GATED TWICE, BOTH CHEAPLY, BECAUSE EVERY REVIEW TURN COMES THROUGH HERE. First on
 * their words carrying a fact or a claim at all (no model call), then on a fact having actually
 * moved before the research read runs (no paid read). A question about the plan costs nothing.
 */
async function reviewOwnerUpdate(args) {
  const { saved, transcript } = args;
  /**
   * ⚠️ IT DOES NOT DEFER TO THE GAPS STEP, AND AN EARLIER VERSION DID. A plan cannot be built
   * with a blocking gap open, so "hand this back to the gaps step" hands it to a step that can
   * never run again — `resolveCampaignPhase` reads the plan id first and lands on review for
   * ever. What that guard actually did was go silent on every later turn the moment a re-read
   * surfaced a new gap, which is the state where the owner most needs to be heard.
   */
  if (!saved) return { gathered: false };
  const told = ownerToldUsSomething(lastUserText(transcript));
  const claim = ownerClaimsAFix(lastUserText(transcript));
  if (!told) return { gathered: false };
  const step = await readOwnerFacts({ ...args, lateLifetime: true });
  // A claim with no number in it moves nothing here — it is the brief's to act on, and saying so
  // is what stops Blot answering "I fixed the page" as though nothing had been said.
  return { ...step, ...(claim && { claimedAFix: true }) };
}

const skippedAQuestion = (research) => Boolean(research?.continued_without_at) && (research.gaps || []).some((g) => g.fix?.kind === "ask");

/**
 * The assets step, closed on the owner's own words.
 *
 * ⚠️ IT RUNS AFTER the branch above, not as one of them, so it can also close on the
 * SAME turn the questions did. An owner who said "use this one as is" in their first
 * message has already answered; asking them again is the step failing at the one job it
 * has. Nothing to close on leaves the record unwritten, which is what puts the question
 * up.
 *
 * Only while no ads exist: once a set is written the question is moot, and a conversation
 * that was mid-flight when this step shipped must not walk backwards into it.
 */
/**
 * The offer step: whether this campaign runs a promotion.
 *
 * ⚠️ LAST AND NOT AN ELSE, exactly like the assets step, so it can close on the SAME turn
 * the budget and goal did — an owner whose first message was "run 20% off for me" is never
 * asked. Its own guards keep it inert on every turn that is not its own.
 *
 * ⚠️ AND IT CLOSES HERE, NEVER IN A TOOL. The phase and the tool set are both resolved once
 * at the top of a turn, so a tool that closes a step runs after the turn has already
 * decided what it can do. That is the assets beat's scar and it is not worth having twice.
 */
async function advanceOffer({ io, productId, transcript, meter, extractTheOffer, nowIso }) {
  const research = readResearch(io.conversation, { productId });
  if (!research) return;
  if (offerSettled(readOfferRecord(io.conversation, { productId }))) return;
  // Once the ads exist the copy is decided; a promotion arriving now would sit in the plan
  // with no ad mentioning it.
  if (currentAngles(readAnglesRecord(io.conversation, { productId }))) return;

  // The tap is matched, never interpreted — see NO_OFFER_TEXT. It settles the step with no
  // model call, so the one answer given with a finger is the one that cannot be misread.
  if (saidNoOffer(lastUserText(transcript))) {
    return () => persistOffer({ ...io, productId, offer: null, nowIso });
  }

  const offer = await extractTheOffer({ transcript, meter });
  // `undefined` is "they have not answered" and leaves the step open. `null` is "there is
  // no promotion", which is a real answer and closes it. Collapsing the two asks forever.
  if (offer === undefined) return;
  return () => persistOffer({ ...io, productId, offer, nowIso });
}

async function advanceCreatives({ io, productId, transcript, meter, extractUses, gatherArgs = {}, nowIso }) {
  const research = readResearch(io.conversation, { productId });
  if (!research || hasOpenGaps(research)) return;
  if (creativesSettled(readCreativesRecord(io.conversation, { productId }))) return;
  if (currentAngles(readAnglesRecord(io.conversation, { productId }))) return;

  /**
   * ⚠️ NOT research.sections.creatives.shared — THAT IS A SNAPSHOT AND THIS STEP IS ABOUT
   * PICTURES THAT ARRIVE LATER. Research runs once, at the gaps step; an owner drops an ad
   * in whenever they feel like it, and the whole point of this step is to ask about one.
   * Reading the snapshot meant a picture shared after research had no id this step knew,
   * so the answer was dropped and the step never closed. See refreshSharedCreatives.
   *
   * The live list comes off gatherArgs, which is where research already gets it, so the
   * two cannot disagree about what the owner has shared.
   */
  const shared = await refreshSharedCreatives({
    ...io, productId,
    sharedImages: gatherArgs.sharedImages, referenceUrls: gatherArgs.referenceUrls,
  }).catch(() => research.sections?.creatives?.shared || []);

  // ⚠️ THE BUTTON IS MATCHED, NOT INTERPRETED. Everything else on this step closes on a
  // fast model reading the reply, and that is right for an answer written in their own
  // words. It is wrong for a tap: a button whose effect depends on a model read is a
  // button that can silently fail and ask again, which is the loop the intake step
  // already paid for. Pressing it settles the step outright, and costs no call.
  if (saidNoCreatives(lastUserText(transcript))) {
    return () => persistCreatives({ ...io, productId, images: [], nowIso });
  }

  const images = await extractUses({ transcript, shared, meter });
  // null is "they have not answered", [] is "they have nothing" — and only the second one
  // closes the step. Collapsing them is how a step starts building on silence.
  if (images === null) return;
  return () => persistCreatives({ ...io, productId, images, nowIso });
}

/** Every record, explicitly empty. Built from the one list so it cannot fall behind it. */
const NO_RECORDS = Object.freeze(Object.fromEntries(CAMPAIGN_RECORD_KEYS.map((k) => [k, null])));

/**
 * The owner handing the angle choice back to Blot.
 *
 * ⚠️ CLOSED HERE, NOT BY A TOOL, AND FOR THE SAME REASON THE ASSETS STEP IS. The phase is
 * resolved once at the top of a turn, so a tool that settles the step runs after the tool
 * set is already fixed — the turn that recorded the answer would have no way to write the
 * ads it just unblocked. The tap closes it before the model is even picked.
 *
 * ⚠️ AND IT IS MATCHED, NEVER READ. The one answer an owner gives with a tap is the one
 * answer that must not depend on a model noticing it. Typing a choice goes the other way,
 * through `record_angle_choice`, because naming two of five arguments in your own words is
 * exactly the judgement a match cannot make.
 *
 * Blot's own order IS the recommendation (see anglePickSchema), so handing it back takes
 * the top N. Recorded as `chosen_by: "blot"` because an angle the owner never argued for
 * teaches less when it loses than one they asked for.
 */
async function advanceAnglePick({ io, productId, transcript, nowIso }) {
  const record = readAnglePickRecord(io.conversation, { productId });
  if (!record || anglePickSettled(record)) return;
  const options = currentAngleOptions(record)?.options || [];
  if (!options.length) return;

  const said = lastUserText(transcript);
  const n = saidBlotPicks(said);
  if (!n) return;

  await markAnglesChosen({ ...io, chosen: options.slice(0, n), chosenBy: "blot", ownerSaid: said, nowIso });
}

export async function advanceCampaignFlow({
  supabase, userId, conversationId, conversation, productId, productTitle = null, transcript,
  currency = "USD", gatherArgs = {}, emitSSE = null, meter, phase = null,
  extract = extractIntake, gather = gatherResearch, loadProduct = defaultReaders.loadProduct, saveFacts = saveProductFacts,
  extractUses = extractCreativeUses, extractTheOffer = extractOffer, nowIso,
}) {
  const io = { supabase, userId, conversationId, conversation };
  // No product yet: nothing to research, but what they said about budget and goal still
  // counts, so the next question asks only for what is missing. Every record is explicitly
  // null rather than absent — the reader can't be used here, because with no product in
  // scope it would hand back another product's campaign.
  if (!productId) {
    const verified = await extract({ transcript, productTitle: null, meter });
    return { gathered: false, intake: mergeIntake(null, verified, { currency }), ...NO_RECORDS };
  }
  const saved = readResearch(conversation, { productId });
  const args = { io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, loadProduct, saveFacts, extractUses, extractTheOffer, nowIso };
  // Past the build, the only step left is reading what the owner has come back with.
  if (phase === PHASES.REVIEW) {
    return { ...(await reviewOwnerUpdate(args)), ...readCampaignRecords(conversation, { productId }) };
  }
  let step = { gathered: false };

  const angles = readAnglesRecord(conversation, { productId });

  if (!saved || hasOpenGaps(saved)) {
    step = await advanceResearch(args);
  } else if (currentAngles(angles) && !anglesAgreed(angles) && ownerSaidGo(transcript, { buttonLabel: ANGLES_GO_LABEL })) {
    // ⚠️ RECORDED HERE, NOT BY A TOOL. The owner's go is the one thing the model must not
    // be trusted to notice: a missed "looks good" puts the same ads up again, and a turn
    // that mistakes a question for a go builds ads nobody agreed to. Their word closes it.
    await markAnglesAgreed({ ...io, ownerSaid: lastUserText(transcript), nowIso });
  } else if (skippedAQuestion(saved) && !readStrategyRecord(conversation, { productId })?.current) {
    // A number they went ahead without, typed before the build runs ("my margin is 40%").
    // Saved and read again, so the strategy this turn writes is priced on it.
    step = await readOwnerFacts(args);
  }

  /**
   * ⚠️ LAST, AND NOT AN ELSE. The assets step closes on the owner's words whenever they
   * say them — including in the same message that closed the questions, which is the only
   * way "don't ask if they already told you" can work. Its own guards keep it inert on
   * every turn that is not its own.
   *
   * It must close HERE and not in a tool: the phase is resolved once, at the top of a
   * turn, so a tool closing the step runs after the tool set is already fixed. Live
   * 2026-09-21, when it was a tool: the owner answered "run as is" and got "Writing those
   * now." and nothing, because the turn that recorded the answer had no way to write ads.
   */
  const failed = (step) => (err) => { console.error(`[advanceCampaignFlow] ${step} step failed:`, err?.message || err); };
  // The two reads run together, since each is a model call the reply waits on. Their writes
  // go one at a time: two mergeConversationKey writes in flight lose a key. Each step hands
  // back its write rather than making it; the assets read's own refresh is the only write
  // before this point, and the offer read makes none.
  const writes = await Promise.all([
    advanceOffer(args).catch(failed("offer")),
    advanceCreatives(args).catch(failed("assets")),
  ]);
  for (const [i, write] of writes.entries()) {
    if (write) await write().catch(failed(i === 0 ? "offer" : "assets"));
  }
  await advanceAnglePick(args).catch((err) => console.error("[advanceCampaignFlow] angle pick step failed:", err?.message || err));

  // ⚠️ READ BACK THROUGH THE SHARED READER, so what this returns and what runBlot reads
  // are the same four keys by construction. They used to be two hand-written lists, which
  // is how a record got added to one and not the other. See campaignRecords.js.
  return { ...step, ...readCampaignRecords(conversation, { productId }) };
}
