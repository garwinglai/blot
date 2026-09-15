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
import { readResearch, hasOpenGaps, mergeIntake, persistResearch, markContinuedWithout, CONTINUE_WITHOUT_TEXT } from "./research/researchRecord";
import { readStrategyRecord, isAgreed, markStrategyAgreed } from "./strategy/strategyRecord";
import { saveProductFacts } from "./research/saveProductFacts";
import { agreeButtonLabel } from "./phase";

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

async function advanceResearch({ io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, saveFacts, nowIso }) {
  if (saved && ownerWentAhead(transcript)) {
    await markContinuedWithout({ ...io, nowIso });
    return { gathered: false };
  }
  const verified = await extract({ transcript, productTitle, meter });
  const intake = mergeIntake(saved?.intake, verified, { currency });
  if (!intakeComplete(intake)) return { gathered: false, intake };

  const { supabase, userId, conversation } = io;
  if (saved) await saveFacts({ supabase, userId, productId, gaps: saved.gaps, verified });
  try {
    emitSSE?.({ type: "thinking", step: saved ? "Checking what you fixed..." : "Researching your business..." });
  } catch { /* the stream may already be closed */ }
  const out = await gather({ supabase, userId, conversation, productId, productTitle, intake, emitSSE, ...gatherArgs });
  // Sequential on purpose: two writes to the same metadata row at once lose one key.
  if (Object.keys(out.cacheUpdates || {}).length) {
    await mergeConversationKey({ ...io, key: "strategist_cache", mutate: (existing) => ({ ...(existing || {}), ...out.cacheUpdates }) });
  }
  await persistResearch({ ...io, productId, intake, sections: out.sections, gaps: out.gaps, blindTo: out.blindTo, nowIso });
  const stillOpen = new Set(out.gaps.map((g) => g.id));
  const closedGaps = (saved?.gaps || []).filter((g) => !stillOpen.has(g.id)).map((g) => g.label);
  // Saved and re-read first, so an answer sent with "skip the rest" still counts. Going
  // ahead covers what they were asked, not a gap this read has only just found.
  const asked = new Set((saved?.gaps || []).map((g) => g.id));
  if (saved && (verified.continue_without || ownerSaidDone(transcript)) && out.gaps.every((g) => asked.has(g.id))) {
    await markContinuedWithout({ ...io, nowIso });
  }
  return { gathered: true, intake, closedGaps };
}

export async function advanceCampaignFlow({
  supabase, userId, conversationId, conversation, productId, productTitle = null, transcript,
  currency = "USD", gatherArgs = {}, emitSSE = null, meter,
  extract = extractIntake, gather = gatherResearch, saveFacts = saveProductFacts, nowIso,
}) {
  const io = { supabase, userId, conversationId, conversation };
  // No product yet: nothing to research, but what they said about budget and goal still
  // counts, so the next question asks only for what is missing.
  if (!productId) {
    const verified = await extract({ transcript, productTitle: null, meter });
    return { gathered: false, intake: mergeIntake(null, verified, { currency }), research: null, strategy: null };
  }
  const saved = readResearch(conversation, { productId });
  let step = { gathered: false };

  if (!saved || hasOpenGaps(saved)) {
    step = await advanceResearch({ io, saved, productId, productTitle, transcript, currency, gatherArgs, emitSSE, meter, extract, gather, saveFacts, nowIso });
  } else {
    const strategy = readStrategyRecord(conversation, { productId });
    if (strategy?.current && !isAgreed(strategy) && ownerSaidGo(transcript, { buttonLabel: agreeButtonLabel(strategy) })) {
      await markStrategyAgreed({ ...io, ownerSaid: lastUserText(transcript), nowIso });
    }
  }

  return {
    ...step,
    research: readResearch(conversation, { productId }),
    strategy: readStrategyRecord(conversation, { productId }),
  };
}
