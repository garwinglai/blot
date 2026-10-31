/**
 * campaign_setup's save: what the owner told Blot about the campaign, checked against their own
 * words, saved, and the research read once there is enough to price it.
 *
 * ⚠️ THE NUMBERS ARE STILL CHECKED IN CODE (verifyIntake). The step machine had a model read the
 * owner's reply into these fields; now Blot passes them, and a number the owner never typed is
 * dropped the same way, so nothing Blot infers is saved as theirs.
 */
import { verifyIntake, intakeComplete } from "../intake/verifyIntake";
import { mergeIntake, readResearch as readResearchRecord, productMoved } from "../research/researchRecord";
import { readProductCheck, productCheckOpen } from "../research/productCheck";
import { saveProductFacts } from "../research/saveProductFacts";
import { checkProduct } from "../productStep";
import { defaultReaders } from "../research/researchReaders";
import { readResearch } from "./readResearch";
import { mergeConversationKey } from "../mergeConversationKey";

// ⚠️ A PARTIAL SETUP IS KEPT (step 4, 2026-10-31). The step machine re-read the whole chat each turn,
// so a budget said before the goal was never lost. Saves are per call now, so what is known before
// research can run waits here (conversation metadata, JSONB, no schema change).
export const SETUP_DRAFT_KEY = "campaign_setup_intake";

/** Each number Blot may pass, and where verifyIntake keeps it when the owner really said it. */
const CHECKED = {
  budget_amount: "daily_budget_cents", close_rate_pct: "close_rate_pct", lead_value_amount: "lead_value_cents",
  subscriber_months: "subscriber_months", lifetime_value_amount: "lifetime_value_cents",
  cost_per_result_amount: "stated_cost_per_result_cents", margin_pct: "margin_pct", unit_cost_amount: "unit_cost_cents",
  goal: "goal",
};

/** What is still missing before research can run. Pure. */
export function missingIntake(intake) {
  return [
    !(intake?.daily_budget_cents || intake?.budget_deferred) && "budget",
    !(intake?.goal || intake?.goal_deferred || intake?.objective || intake?.objective_named) && "goal",
  ].filter(Boolean);
}

/** The open asks research found, as the reply needs them. Pure. */
export const openAsks = (research) => (research?.gaps || []).map(({ id, label, why, fix }) => ({ id, label, why, how: fix?.kind || null }));

/**
 * @param {{ io, campaign: { productId, productTitle, currency, transcript, gatherArgs, emitSSE }, input: object, refresh?: boolean }} args
 */
export async function saveSetup({ io, campaign, input = {}, refresh = false, loadProduct = defaultReaders.loadProduct, gather, nowIso }) {
  const { productId, productTitle, currency = "USD", transcript, gatherArgs, emitSSE } = campaign;
  if (!productId) return { error: "needs_product", fix: "Ask which product this campaign is for: they pick it by typing @." };
  const verified = verifyIntake(input, transcript);
  const dropped = Object.entries(CHECKED).filter(([given, kept]) => input[given] && verified[kept] == null).map(([given]) => given);
  const saved = readResearchRecord(io.conversation, { productId });
  const check = saved ? null : readProductCheck(io.conversation, { productId });
  const draft = io.conversation?.metadata?.[SETUP_DRAFT_KEY];
  const before = saved?.intake ?? check?.intake ?? (draft?.product_id === productId ? draft.intake : null);
  const intake = mergeIntake(before, verified, { currency });
  // ⚠️ WHAT IS ON FILE, NOT ONLY WHAT THIS CALL ADDED (yardstick step 4, 2026-10-31). The result listed
  // only this call's fields, so a save with nothing new came back empty, and Blot told the owner
  // "nothing was saved, even though I said it was" three times about a setup that was saved.
  const result = {
    saved_now: Object.keys(verified).filter((k) => verified[k] != null && verified[k] !== false),
    on_file: Object.fromEntries(Object.entries(intake || {}).filter(([, v]) => v != null && v !== false)),
    ...(dropped.length && { not_saved: dropped, why: "They never said these in this chat, so they stay unsaved. Ask, or go on without." }),
  };
  const missing = missingIntake(intake);
  if (missing.length) {
    if (io.supabase) await mergeConversationKey({ ...io, key: SETUP_DRAFT_KEY, mutate: () => ({ product_id: productId, intake }) });
    return { ...result, missing };
  }

  if (!saved) {
    const product = await checkProduct({ io, check, productId, intake, verified, wentAhead: Boolean(input.skip_product_questions), emitSSE, loadProduct, saveFacts: saveProductFacts, nowIso });
    if (productCheckOpen(product.check)) return { ...result, product_questions: product.check.gaps.map(({ id, label }) => ({ id, label })) };
  } else {
    const { saved: wrote = [] } = (await saveProductFacts({ supabase: io.supabase, userId: io.userId, productId, gaps: saved.gaps, verified })) || {};
    const moved = productMoved(saved, await loadProduct({ supabase: io.supabase, userId: io.userId, productId }).catch(() => null));
    const same = !wrote.length && JSON.stringify(intake) === JSON.stringify(saved.intake);
    if (same && !moved && !refresh) return { ...result, research: "unchanged", open_asks: openAsks(saved) };
  }
  const read = await readResearch({ io, saved, productId, productTitle, intake, gatherArgs, emitSSE, ...(gather && { gather }), nowIso });
  return { ...result, research: "read", closed: read.closedGaps, open_asks: openAsks({ gaps: read.out.gaps }) };
}

export { intakeComplete };
