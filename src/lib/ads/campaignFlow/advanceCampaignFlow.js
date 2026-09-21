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
import { readResearch, hasOpenGaps, mergeIntake, settleLeadDestination, persistResearch, markContinuedWithout, CONTINUE_WITHOUT_TEXT } from "./research/researchRecord";
import { readStrategyRecord } from "./strategy/strategyRecord";
import { readAnglesRecord, currentAngles, anglesAgreed, markAnglesAgreed, ANGLES_GO_LABEL } from "./angles/anglesRecord";
import { readCampaignRecords, CAMPAIGN_RECORD_KEYS } from "./campaignRecords";
import { saveProductFacts } from "./research/saveProductFacts";

const GO_AHEAD = /\b(continue|carry on|keep going|go ahead|proceed|move on|skip (it|that|this|them)|just build|build it|you can generate|generate (it|them)|lets (go|do it|test))\b/;
const HOLD = /\b(don ?t|not|no|wait|stop|hold|before|until|yet)\b|\d/;

/**
 * The owner going ahead without what's missing: the button, their own words for it, or a
 * plain yes to a message that offered the button. A number in the reply is an answer, not
 * a wave-through, so it goes to the extraction instead.
 */
export function ownerWentAhead(transcript) {
  const said = normalizeSaid(lastUserText(transcript));
  if (!said || HOLD.test(said)) return said === normalizeSaid(CONTINUE_WITHOUT_TEXT);
  if (said === normalizeSaid(CONTINUE_WITHOUT_TEXT)) return true;
  if (said.split(" ").length <= 8 && GO_AHEAD.test(said)) return true;
  const offered = [...(transcript || [])].reverse().find((m) => m?.role === "assistant")?.content || "";
  return (offered.includes(CONTINUE_WITHOUT_TEXT) || offered.includes(encodeURIComponent(CONTINUE_WITHOUT_TEXT))) && ownerSaidGo(transcript);
}

/** "done" is what the gaps message asks for once they've fixed what they want to. */
const ownerSaidDone = (transcript) => {
  const said = normalizeSaid(lastUserText(transcript));
  return /^(ok |okay |all )?done\b/.test(said) && said.split(" ").length <= 6 && !HOLD.test(said);
};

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
  if (!intakeComplete(intake)) return { gathered: false, intake };

  let product = null;
  if (saved) {
    await saveFacts({ supabase: io.supabase, userId: io.userId, productId, gaps: saved.gaps, verified });
  } else {
    const wentAhead = skippedProduct || Boolean(check && (verified.continue_without || ownerSaidDone(transcript)));
    product = await checkProduct({ io, check, productId, intake, verified, wentAhead, emitSSE, loadProduct, saveFacts, nowIso });
    if (productCheckOpen(product.check)) return { gathered: false, intake: product.intake, closedGaps: product.closedGaps };
  }
  const { out, closedGaps, intake: settled } = await readAgain({ io, saved, productId, productTitle, intake: product?.intake || intake, gatherArgs, emitSSE, gather, nowIso });
  // Saved and re-read first, so an answer sent with "skip the rest" still counts. Going
  // ahead covers what they were asked, not a gap this read has only just found.
  const asked = new Set((saved?.gaps || []).map((g) => g.id));
  if (saved && (verified.continue_without || ownerSaidDone(transcript)) && out.gaps.every((g) => asked.has(g.id))) {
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
 * A question they went ahead without, answered once the strategy is in front of them
 * ("my LTV is about 3 months"). Saved and read again, so the revision prices it.
 */
async function readLateAnswer({ io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, saveFacts, nowIso }) {
  const verified = await extract({ transcript, productTitle, meter });
  const { saved: wrote = [] } = (await saveFacts({ supabase: io.supabase, userId: io.userId, productId, gaps: saved.gaps, verified })) || {};
  const intake = mergeIntake(saved.intake, verified, { currency });
  const rateChanged = ["close_rate_pct", "lead_value_cents"].some((k) => (intake[k] ?? null) !== (saved.intake?.[k] ?? null));
  if (!wrote.length && !rateChanged) return { gathered: false };
  const { closedGaps } = await readAgain({ io, saved, productId, productTitle, intake, gatherArgs, emitSSE, gather, nowIso });
  return { gathered: true, intake, closedGaps };
}

const skippedAQuestion = (research) => Boolean(research?.continued_without_at) && (research.gaps || []).some((g) => g.fix?.kind === "ask");

/** Every record, explicitly empty. Built from the one list so it cannot fall behind it. */
const NO_RECORDS = Object.freeze(Object.fromEntries(CAMPAIGN_RECORD_KEYS.map((k) => [k, null])));

export async function advanceCampaignFlow({
  supabase, userId, conversationId, conversation, productId, productTitle = null, transcript,
  currency = "USD", gatherArgs = {}, emitSSE = null, meter,
  extract = extractIntake, gather = gatherResearch, loadProduct = defaultReaders.loadProduct, saveFacts = saveProductFacts, nowIso,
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
  const args = { io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, loadProduct, saveFacts, nowIso };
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
    step = await readLateAnswer(args);
  }

  // ⚠️ READ BACK THROUGH THE SHARED READER, so what this returns and what runBlot reads
  // are the same four keys by construction. They used to be two hand-written lists, which
  // is how a record got added to one and not the other. See campaignRecords.js.
  return { ...step, ...readCampaignRecords(conversation, { productId }) };
}
