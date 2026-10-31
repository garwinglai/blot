/**
 * The research read for a campaign being set up: every source read, then saved on the
 * conversation. Moved here from advanceCampaignFlow (step 4 of the one-agent simplification,
 * 2026-10-31): Blot calls it through campaign_setup instead of the step machine calling it.
 */
import { gatherResearch } from "../research/gatherResearch";
import { persistResearch, settleLeadDestination } from "../research/researchRecord";
import { readProductCheck } from "../research/productCheck";
import { mergeConversationKey } from "../mergeConversationKey";

/** @returns {Promise<{ out, intake, closedGaps: string[] }>} */
export async function readResearch({ io, saved = null, productId, productTitle, intake, gatherArgs = {}, emitSSE = null, gather = gatherResearch, nowIso }) {
  const { supabase, userId, conversation } = io;
  try {
    emitSSE?.({ type: "thinking", step: saved ? "Checking what you fixed..." : "Researching your business..." });
  } catch { /* the stream may already be closed */ }
  const out = await gather({ supabase, userId, conversation, productId, productTitle, intake, emitSSE, ...gatherArgs });
  // ⚠️ ONE WRITE AT A TIME: two writes to the same metadata row at once lose one key.
  if (Object.keys(out.cacheUpdates || {}).length) {
    await mergeConversationKey({ ...io, key: "strategist_cache", mutate: (existing) => ({ ...(existing || {}), ...out.cacheUpdates }) });
  }
  // Where a lead campaign's leads go, settled from what research read: a product with a website
  // link sends people there, one without uses a form. Re-derived on every read.
  const settled = settleLeadDestination(intake, out.sections);
  const check = readProductCheck(conversation, { productId });
  const productSkipped = check?.continued_without_at ? check.gaps.map(({ id, label }) => ({ id, label })) : [];
  await persistResearch({ ...io, productId, intake: settled, sections: out.sections, gaps: out.gaps, blindTo: out.blindTo, productSkipped, nowIso });
  const stillOpen = new Set(out.gaps.map((g) => g.id));
  return { out, intake: settled, closedGaps: (saved?.gaps || []).filter((g) => !stillOpen.has(g.id)).map((g) => g.label) };
}
