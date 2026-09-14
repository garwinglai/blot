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
 * in the products panel is in front of Blot when the owner says done.
 */
import { normalizeSaid, lastUserText } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { mergeConversationKey } from "./mergeConversationKey";
import { extractIntake } from "./intake/extractIntake";
import { intakeComplete } from "./intake/verifyIntake";
import { gatherResearch } from "./research/gatherResearch";
import { readResearch, hasOpenGaps, mergeIntake, persistResearch, markContinuedWithout } from "./research/researchRecord";

/** What the "continue without" button sends. Matched exactly, so it needs no model. */
export const CONTINUE_WITHOUT_TEXT = "Continue without these";

export async function advanceCampaignFlow({
  supabase, userId, conversationId, conversation, productId, productTitle = null, transcript,
  currency = "USD", gatherArgs = {}, emitSSE = null, meter,
  extract = extractIntake, gather = gatherResearch, nowIso,
}) {
  const saved = readResearch(conversation, { productId });
  const io = { supabase, userId, conversationId, conversation };
  const result = (gathered = false) => ({ research: readResearch(conversation, { productId }), gathered });
  if (!productId || (saved && !hasOpenGaps(saved))) return result();

  if (saved && normalizeSaid(lastUserText(transcript)) === normalizeSaid(CONTINUE_WITHOUT_TEXT)) {
    await markContinuedWithout({ ...io, nowIso });
    return result();
  }

  const verified = await extract({ transcript, productTitle, meter });
  if (saved && verified.continue_without) {
    await markContinuedWithout({ ...io, nowIso });
    return result();
  }
  const intake = mergeIntake(saved?.intake, verified, { currency });
  if (!intakeComplete(intake)) return { ...result(), intake };

  const out = await gather({ supabase, userId, conversation, productId, productTitle, intake, emitSSE, ...gatherArgs });
  // Sequential on purpose: two writes to the same metadata row at once lose one key.
  if (Object.keys(out.cacheUpdates || {}).length) {
    await mergeConversationKey({ ...io, key: "strategist_cache", mutate: (existing) => ({ ...(existing || {}), ...out.cacheUpdates }) });
  }
  await persistResearch({ ...io, productId, intake, sections: out.sections, gaps: out.gaps, blindTo: out.blindTo, nowIso });
  return { ...result(true), intake };
}
