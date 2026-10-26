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
import { creativeV2On, isV2 } from "@/lib/ads/creative/v2/flag";
import { writeOwnerIdeas } from "@/lib/ads/creative/v2/writeOwnerIdea";
import { writeDescribedAd } from "@/lib/ads/creative/v3/describedAd";
import { wordsTheyAsked } from "@/lib/ads/creative/v3/askedWords";
import { normalizeSaid, lastUserText, ownerSaidGo } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { mergeConversationKey } from "./mergeConversationKey";
import { extractIntake } from "./intake/extractIntake";
import { intakeComplete } from "./intake/verifyIntake";
import { gatherResearch } from "./research/gatherResearch";
import { defaultReaders } from "./research/researchReaders";
import { readProductCheck, productCheckOpen } from "./research/productCheck";
import { checkProduct } from "./productStep";
import { readResearch, hasOpenGaps, mergeIntake, settleLeadDestination, persistResearch, markContinuedWithout, refreshSharedCreatives, CONTINUE_WITHOUT_TEXT, productMoved } from "./research/researchRecord";
import { readStrategyRecord } from "./strategy/strategyRecord";
import { readAnglePickRecord, currentAngleOptions, anglePickSettled, markAnglesChosen, saidBlotPicks } from "./angles/anglePickRecord";
import { readOfferRecord, offerSettled, persistOffer, saidNoOffer, NO_OFFER_TEXTS, saidUseDiscount, saidLeaveDiscount, USE_DISCOUNT_TEXT, LEAVE_DISCOUNT_TEXT } from "./offer/offerRecord";
import { findPageDiscount } from "./offer/pageDiscount";
import {
  readOwnAdsRecord, ownAdsAsked, ownAdsAnswered, persistOwnAdsAnswer, persistReconcileDecision, saidNoOwnAds, saidExactly, persistEarlierChecked,
  KEEP_CURRENT_TEXT, FILL_REST_TEXT, KEEP_AS_IS_TEXT, RECONCILE_TEXTS,
} from "./ownAds/ownAdsRecord";
import { creativePlan } from "./ownAds/creativePlan";
import { ownAdsShared } from "./ownAds/ownAdConcepts";
import { readCountReply } from "./ownAds/readCountReply";
import { readProvided, PICTURE_WORDS } from "./ownAds/readProvided";
import { extractOffer } from "./offer/extractOffer";
import { readConceptsRecord, currentConcepts, conceptsSettled, chosenConcepts, markConceptsChosen, saidBlotPicksConcepts, idsOnlyReply, blotConceptPicks, BLOT_PICKS_CONCEPTS_TEXT } from "./concepts/conceptsRecord";
import {
  readImagesRecord, imagesAsked, imagesSettled, imageChoiceFor, persistImageChoices, saidGenerateAll, GENERATE_ALL_TEXT,
  persistAllGenerate, persistImagesConfirmed, saidConfirmBuild, CONFIRM_BUILD_TEXT,
} from "./images/imagesRecord";
import { extractImageChoices } from "./images/extractImageChoices";
import { deriveAdCapacity } from "./angles/adCapacity";
import { angleCount, defaultPicks, anglesOf, conceptsOnMenu, readPickReply, ideaConcepts, MORE_IDEAS_TEXT } from "./angles/menuPicks";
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
const ELSEWHERE = new Set([
  ...NO_OFFER_TEXTS, BLOT_PICKS_CONCEPTS_TEXT, GENERATE_ALL_TEXT, USE_DISCOUNT_TEXT, LEAVE_DISCOUNT_TEXT,
  ...RECONCILE_TEXTS, CONFIRM_BUILD_TEXT, MORE_IDEAS_TEXT,
].map(normalizeSaid));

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
  if (HOLD.test(said)) return false;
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

async function advanceResearch({ io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, loadProduct, saveFacts, moved = false, nowIso }) {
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
      && !verified.continue_without && !ownerSaidDone(transcript) && !ownerClaimsAFix(lastUserText(transcript))
      && !moved;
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
 * The offer step: whether this campaign runs a promotion.
 *
 * ⚠️ LAST AND NOT AN ELSE, so it can close on the SAME turn
 * the budget and goal did — an owner whose first message was "run 20% off for me" is never
 * asked. Its own guards keep it inert on every turn that is not its own.
 *
 * ⚠️ AND IT CLOSES HERE, NEVER IN A TOOL. The phase and the tool set are both resolved once
 * at the top of a turn, so a tool that closes a step runs after the turn has already
 * decided what it can do.
 */
async function advanceOffer({ io, productId, transcript, meter, extractTheOffer, nowIso }) {
  const research = readResearch(io.conversation, { productId });
  if (!research) return;
  if (offerSettled(readOfferRecord(io.conversation, { productId }))) return;
  // Once concepts exist the hooks are written; a promotion arriving now would sit in the
  // plan with no ad built around it. Same guard as resolveCampaignPhase.
  if (currentConcepts(readConceptsRecord(io.conversation, { productId }))) return;

  const said = lastUserText(transcript);
  const discount = findPageDiscount(research);
  // The money-off check's taps, matched with no model call. "Use it" confirms the discount as
  // their page words it, which is the only form of it anyone has seen.
  if (discount && saidUseDiscount(said)) {
    return () => persistOffer({ ...io, productId, offer: { text: discount, source: "page_confirmed" }, nowIso });
  }
  if (saidLeaveDiscount(said)) return () => persistOffer({ ...io, productId, offer: null, nowIso });

  /**
   * ⚠️ READ ONLY WHEN IT COULD BE AN OFFER. The step is now asked only about money off, so on
   * most turns before the build nobody has asked, and a Haiku read of every one of them would
   * be paid for nothing. An owner who volunteers an offer ("run 20% off") says a word this
   * catches, and is still heard on the turn they say it. Money-off words only: "free trial
   * signups" is a goal, and reading it as an offer is how one got saved (dogfood 2026-09-30).
   */
  if (!/%|\boff\b|discount|coupon|\bcode\b|deal|offer|promo|\bsale\b|bonus|bundle/i.test(said)) return;
  const offer = await extractTheOffer({ transcript, meter });
  // `undefined` is "they have not answered" and leaves the step open. `null` is "there is
  // no promotion", which is a real answer and closes it. Collapsing the two asks forever.
  if (offer === undefined) return;
  return () => persistOffer({ ...io, productId, offer, nowIso });
}

/**
 * The own-ads step: do they already have ads to run? Owner call 2026-09-29.
 *
 * ⚠️ WHAT THEY ALREADY GAVE IS THE ANSWER, AND THE QUESTION IS SKIPPED. An owner who tagged
 * their ads in the first message, asked for a reference to be copied, or described a picture,
 * earlier in the chat, has answered before being asked, the same way a budget named up front
 * is never asked for. So on the turn the step opens, the conversation is read once for what
 * they provided (readProvided). Anything found is recorded as their answer, and the count step
 * says it back. Nothing found, and the question goes up.
 *
 * Once asked, their reply is read the same way: pictures attached to it, a reference to copy,
 * a description. A picture attached to the reply is an ad even if the read did not place it,
 * because an ad is what was asked for. The tab, or a plain "no, make them", means Blot makes
 * them all. Anything else is a question the step answers.
 */
async function advanceOwnAds({ io, productId, transcript, gatherArgs = {}, meter, extractProvided = readProvided, nowIso }) {
  const research = readResearch(io.conversation, { productId });
  if (!research || hasOpenGaps(research)) return;
  // A conversation already at the angle menu walks the way it started (see resolveCampaignPhase).
  if (currentConcepts(readConceptsRecord(io.conversation, { productId })) || currentAngleOptions(readAnglePickRecord(io.conversation, { productId }))) return;
  if (!offerSettled(readOfferRecord(io.conversation, { productId })) && findPageDiscount(research)) return;
  const record = readOwnAdsRecord(io.conversation, { productId });
  if (ownAdsAnswered(record)) return;

  const asked = ownAdsAsked(record);
  const said = lastUserText(transcript);
  const answer = (args) => persistOwnAdsAnswer({ ...io, productId, nowIso, ...args });
  if (asked && saidGenerateAll(said)) return answer({ answer: "generate" });
  if (!asked && record?.earlier_checked_at) return;

  const attached = asked ? gatherArgs.turnAssetIds || [] : [];
  const shared = await refreshSharedCreatives({ ...io, productId, sharedImages: gatherArgs.sharedImages, referenceUrls: gatherArgs.referenceUrls })
    .catch(() => research.sections?.creatives?.shared || []);
  const references = readResearch(io.conversation, { productId })?.sections?.creatives?.references || [];
  const owner = (transcript || []).filter((m) => m?.role === "user").map((m) => String(m.content || "")).join("\n");
  const anything = shared.length || references.length || attached.length || PICTURE_WORDS.test(owner);

  const items = anything ? await extractProvided({ transcript, shared, references, meter }) : [];
  for (const id of attached) {
    if (!items.some((i) => i.asset_id === id)) items.push({ key: id, source: "own_ad", asset_id: id });
  }
  if (items.length) return answer({ answer: "shared", items, fromEarlier: !asked });
  if (!asked) return persistEarlierChecked({ ...io, productId, nowIso });
  if (saidNoOwnAds(said)) return answer({ answer: "generate" });
}

/**
 * The count check: what they shared does not match what the budget reads.
 *
 * Fewer: "Keep current" builds with theirs, "Have Blot generate the rest" opens the picker for
 * the missing ones, and attaching more recounts. More: "Keep as is" builds with all of them,
 * and naming one to drop builds without it. Both close on this turn, so the build (or the
 * picker) follows at once.
 */
async function advanceAdCount({ io, productId, transcript, gatherArgs = {}, meter, readCount = readCountReply, nowIso }) {
  const before = readOwnAdsRecord(io.conversation, { productId });
  const research = readResearch(io.conversation, { productId });
  const asked = creativePlan({ ownAds: before, research });
  if (!asked?.open || !(before.reconcile?.asked_at && before.reconcile.own_count === asked.own)) return;
  const said = lastUserText(transcript);

  /**
   * More pictures attached here join what they provided. ⚠️ AND THEIR WORDS STILL COUNT. Dogfood
   * 2026-09-29: "#ad7 use this one then generate the rest" added the picture and then asked the
   * count question again, because the reply was only read for its pictures.
   */
  const attached = gatherArgs.turnAssetIds || [];
  if (attached.length) {
    await refreshSharedCreatives({ ...io, productId, sharedImages: gatherArgs.sharedImages, referenceUrls: gatherArgs.referenceUrls });
    await persistOwnAdsAnswer({ ...io, productId, answer: "shared", items: attached.map((id) => ({ key: id, source: "own_ad", asset_id: id })), nowIso });
  }
  const record = readOwnAdsRecord(io.conversation, { productId });
  const plan = creativePlan({ ownAds: record, research });
  if (!plan?.gap) return;
  // The decision answers the count as it stands now, pictures just added included.
  const decide = (d) => persistReconcileDecision({ ...io, decision: d.decision, dropped: d.dropped || [], ownCount: plan.own, nowIso });
  if (plan.gap === "under" && saidExactly(said, FILL_REST_TEXT)) return decide({ decision: "fill" });
  if (saidExactly(said, plan.gap === "under" ? KEEP_CURRENT_TEXT : KEEP_AS_IS_TEXT)) return decide({ decision: "keep" });
  const words = attached.length ? said.replace(/#\S+/g, "").trim() : said;
  const read = await readCount({ text: words, gap: plan.gap, ads: ownAdsShared(record, research), target: plan.target, meter });
  if (read) await decide(read);
}

/**
 * The images step: where each kept concept's picture comes from, closed on the owner's words.
 *
 * Only once the question has been put for these concepts (runBlot records that when it
 * shows the message). The tap is matched, never read; a written answer goes to a fast
 * reader, and a reply covering some concepts is kept while the rest are asked about.
 * Hands back its write, like the offer step, so the two reads can run together.
 */
/** The ad an owner described for a concept, as the picture fields withOwnerPicture puts on it. */
async function describedPicture({ research, concept, description, meter }) {
  const asked = await wordsTheyAsked(description, { meter });
  const words = asked === null ? concept.hook || null : asked;
  const { idea } = await writeDescribedAd({ research, description, words, meter });
  return { hook: idea.on_image_words, build: idea.build, image_prompt: idea.image_prompt, photo: idea.photo, picture: idea.picture };
}

async function advanceImages({ io, productId, transcript, meter, extractImages, gatherArgs = {}, nowIso }) {
  const concepts = chosenConcepts(readConceptsRecord(io.conversation, { productId }));
  if (!concepts.length) return;
  const record = readImagesRecord(io.conversation, { productId });
  if (!imagesAsked(record, concepts) || record?.confirmed_at) return;
  const said = lastUserText(transcript);

  // The matchup is up and they agreed to it: build.
  if (imagesSettled(record, concepts) && saidConfirmBuild(said)) {
    return () => persistImagesConfirmed({ ...io, nowIso });
  }
  if (saidGenerateAll(said)) {
    const rest = concepts.filter((c) => !imageChoiceFor(record, c.id)).map((c) => ({ concept_id: c.id, source: "generate" }));
    return () => persistImageChoices({ ...io, choices: rest, nowIso });
  }

  /**
   * ⚠️ THE LIVE LIST, NOT research's SNAPSHOT: an owner drops a picture in whenever they
   * like, and this step is exactly where they do. See refreshSharedCreatives.
   */
  const research = readResearch(io.conversation, { productId });
  const shared = await refreshSharedCreatives({
    ...io, productId,
    sharedImages: gatherArgs.sharedImages, referenceUrls: gatherArgs.referenceUrls,
  }).catch(() => research?.sections?.creatives?.shared || []);
  const choices = await extractImages({
    transcript, concepts, shared, references: research?.sections?.creatives?.references || [], meter,
  });
  if (!choices) return;
  // A described picture is written once here as the ad they described (v3/describedAd), so the
  // build draws it the way they meant it. Their line when they asked for one, else the concept's.
  const read = await Promise.all(choices.map(async (c) => {
    const concept = concepts.find((x) => x.id === c.concept_id);
    if (c.source !== "describe" || !isV2(concept)) return c;
    const drawn = await describedPicture({ research, concept, description: c.description, meter }).catch((err) => {
      console.warn("[advanceImages] described picture not written, drawn from their words alone:", err?.message || err);
      return null;
    });
    return drawn ? { ...c, drawn } : c;
  }));
  /**
   * ⚠️ ONE ANSWER SETTLES EVERY AD. Owner call 2026-09-29: what they did not mention, Blot
   * makes, and the matchup that follows shows that for every ad, so they correct it there in
   * one pass instead of being asked about each ad in turn.
   */
  const covered = new Set([...read.map((c) => c.concept_id), ...(record.choices || []).map((c) => c.concept_id)]);
  const rest = concepts.filter((c) => !covered.has(c.id)).map((c) => ({ concept_id: c.id, source: "generate", by_default: true }));
  return () => persistImageChoices({ ...io, choices: [...read, ...rest], nowIso });
}

/**
 * The concepts step, closed by the tab or by a reply that is only ids ("1a and 2b").
 *
 * Neither needs a model, so neither waits for one; a pick written in words, or a concept of
 * their own, goes through record_concept_choice. The tab takes as many as the budget can
 * read, the strongest of each angle first and in turn across the angles, so every angle
 * the owner chose is tested. Blot's order within an angle IS its recommendation.
 */
async function advanceConcepts({ io, productId, transcript, nowIso }) {
  const record = readConceptsRecord(io.conversation, { productId });
  if (!record || conceptsSettled(record)) return;
  const concepts = currentConcepts(record)?.concepts || [];
  if (!concepts.length) return;

  const said = lastUserText(transcript);
  if (saidBlotPicksConcepts(said)) {
    const angles = new Set(concepts.map((c) => c.angle_index)).size;
    const max = deriveAdCapacity(readResearch(io.conversation, { productId }))?.max_ads || angles;
    const chosen = blotConceptPicks(concepts, Math.max(max, angles));
    await markConceptsChosen({ ...io, chosen, chosenBy: "blot", ownerSaid: said, nowIso });
    return;
  }
  const ids = idsOnlyReply(said, concepts);
  if (ids) {
    const chosen = ids.map((id) => concepts.find((c) => c.id === id));
    await markConceptsChosen({ ...io, chosen, chosenBy: "owner", ownerSaid: said, nowIso });
  }
}

/** Every record, explicitly empty. Built from the one list so it cannot fall behind it. */
const NO_RECORDS = Object.freeze(Object.fromEntries(CAMPAIGN_RECORD_KEYS.map((k) => [k, null])));

/**
 * The owner handing the angle choice back to Blot.
 *
 * ⚠️ CLOSED HERE, NOT BY A TOOL, AND FOR THE SAME REASON THE IMAGES STEP IS. The phase is
 * resolved once at the top of a turn, so a tool that settles the step runs after the tool
 * set is already fixed — the turn that recorded the answer would have no way to put up the
 * concepts it just unblocked. The tap closes it before the model is even picked.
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
async function advanceAnglePick({ io, productId, productTitle = null, transcript, meter = null, nowIso }) {
  const record = readAnglePickRecord(io.conversation, { productId });
  // Settled by either record: a pick made only of the owner's own ideas chooses no menu angle.
  if (!record || anglePickSettled(record) || conceptsSettled(readConceptsRecord(io.conversation, { productId }))) return;
  const options = currentAngleOptions(record)?.options || [];
  if (!options.length) return;

  const said = lastUserText(transcript);
  const research = readResearch(io.conversation, { productId });
  const concepts = conceptsOnMenu(record, readConceptsRecord(io.conversation, { productId }));
  const tapped = saidBlotPicks(said);

  if (concepts.length) {
    const slots = creativePlan({ ownAds: readOwnAdsRecord(io.conversation, { productId }), research })?.slots || null;
    const pick = tapped ? null : readPickReply(said, concepts);
    if (!tapped && !pick) return;
    const picked = pick ? pick.ids.map((id) => concepts.find((c) => c.id === id)) : defaultPicks(concepts, research, options.length, slots);
    // The owner's own ideas are written up whole here, on the v2 road, before anything reads them
    // (writeOwnerIdea). The old road leaves them as seeds for the build to write up.
    const seeds = ideaConcepts(pick?.ideas);
    const own = seeds.length && creativeV2On() ? await writeOwnerIdeas(seeds, { research, productTitle, meter }) : seeds;
    const chosen = [...picked, ...own];
    const chosenBy = pick ? "owner" : "blot";
    const angles = anglesOf(picked, options);
    if (angles.length) await markAnglesChosen({ ...io, chosen: angles, chosenBy, ownerSaid: said, nowIso });
    await markConceptsChosen({ ...io, chosen, chosenBy, ownerSaid: said, nowIso });
    /**
     * ⚠️ "GENERATE N ADS" IS A GO. Owner call 2026-09-29: every picture is Blot's, so the
     * picture question is never put and the build runs on this same turn. The sentence beside
     * the button ("I have pictures in mind") leaves the images step open, and its question
     * is assembled on this turn (composeStepDocument), which is also where it is recorded.
     */
    if (pick && !pick.pictures) await persistAllGenerate({ ...io, productId, concepts: chosen, nowIso });
    return;
  }

  // A menu put up before it carried concepts: the tab picks the angles, and the concepts
  // step follows as it used to.
  if (!tapped) return;
  // The count the menu told them their budget carries, so the tab takes exactly that many.
  const n = tapped === true ? angleCount(research, options.length) : tapped;
  await markAnglesChosen({ ...io, chosen: options.slice(0, n), chosenBy: "blot", ownerSaid: said, nowIso });
}

export async function advanceCampaignFlow({
  supabase, userId, conversationId, conversation, productId, productTitle = null, transcript,
  currency = "USD", gatherArgs = {}, emitSSE = null, meter, phase = null,
  extract = extractIntake, gather = gatherResearch, loadProduct = defaultReaders.loadProduct, saveFacts = saveProductFacts,
  extractImages = extractImageChoices, extractTheOffer = extractOffer, extractProvided = readProvided, readCount = readCountReply, nowIso,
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
  // Before the build, the product as it stands now against what research priced from. After it,
  // the review step reads what the owner comes back with instead.
  const building = Boolean(readStrategyRecord(conversation, { productId })?.current);
  const moved = saved && !building && phase !== PHASES.REVIEW
    ? productMoved(saved, await loadProduct({ supabase, userId, productId }).catch(() => null))
    : false;
  const args = { io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, loadProduct, saveFacts, extractImages, extractTheOffer, extractProvided, readCount, moved, nowIso };
  // Past the build, the only step left is reading what the owner has come back with.
  if (phase === PHASES.REVIEW) {
    return { ...(await reviewOwnerUpdate(args)), ...readCampaignRecords(conversation, { productId }) };
  }
  let step = { gathered: false };

  if (!saved || hasOpenGaps(saved)) {
    step = await advanceResearch(args);
  } else if (moved) {
    // The product changed since research priced the campaign: in chat, in the panel or by a sync.
    const { closedGaps, intake } = await readAgain({ ...args, intake: saved.intake });
    step = { gathered: true, intake, closedGaps };
  } else if (skippedAQuestion(saved) && !readStrategyRecord(conversation, { productId })?.current) {
    // A number they went ahead without, typed before the build runs ("my margin is 40%").
    // Saved and read again, so the strategy this turn writes is priced on it.
    step = await readOwnerFacts(args);
  }

  /**
   * ⚠️ LAST, AND NOT AN ELSE. These steps close on the owner's words whenever they say them.
   * Each one's own guards keep it inert on every turn that is not its own. They close HERE
   * and not in a tool: the phase is resolved once, at the top of a turn, so a tool closing a
   * step runs after the tool set is already fixed.
   */
  const failed = (step) => (err) => { console.error(`[advanceCampaignFlow] ${step} step failed:`, err?.message || err); };
  // The two reads run together, since each is a model call the reply waits on. Their writes
  // go one at a time: two mergeConversationKey writes in flight lose a key. Each step hands
  // back its write rather than making it; the images read's own refresh is the only write
  // before this point, and the offer read makes none.
  const writes = await Promise.all([
    advanceOffer(args).catch(failed("offer")),
    advanceImages(args).catch(failed("images")),
  ]);
  for (const [i, write] of writes.entries()) {
    if (write) await write().catch(failed(i === 0 ? "offer" : "images"));
  }
  await advanceOwnAds(args).catch(failed("own ads"));
  await advanceAdCount(args).catch(failed("ad count"));
  await advanceAnglePick(args).catch(failed("angle pick"));
  await advanceConcepts(args).catch(failed("concepts"));

  // ⚠️ READ BACK THROUGH THE SHARED READER, so what this returns and what runBlot reads
  // are the same four keys by construction. They used to be two hand-written lists, which
  // is how a record got added to one and not the other. See campaignRecords.js.
  return { ...step, ...readCampaignRecords(conversation, { productId }) };
}
