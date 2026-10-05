/**
 * The v2 tools' ads, written by writeAdIdeas instead of by the chat turn that called them.
 *
 * Each returns the input the tool used to receive from the model ({ ads, buyer_read, ... }), so
 * everything after it (numbering, checks, saving, the assembled message) runs unchanged. The
 * tool's own checks still run on what comes back: the `check` here only decides whether the
 * writer gets its one rewrite.
 */
import { adWriterPrompt, writeAdIdeas, withoutFaultedAds } from "@/lib/ads/creative/v2/writeAdIdeas";
import { ideasInputSchema, moreIdeasInputSchema, typedIdeasInputSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { readOfferRecord } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { meterFor } from "@/lib/billing/credits";
import { recordCheckRejection } from "@/lib/ads/campaignFlow/checkRejections";
import { offeredBefore } from "@/lib/ads/creative/v2/offeredBefore";
import { promptOnPickedBets } from "@/lib/ads/creative/v2/pickBets";
import { adsToWrite } from "@/lib/ads/campaignFlow/prompt/phaseBrief";

const SCHEMAS = { menu: ideasInputSchema, more: moreIdeasInputSchema, typed: typedIdeasInputSchema };

/**
 * @param {object} ctx the tool's ctx
 * @param {{ kind: "menu"|"more"|"typed", request: { heard?, owner_asked? }, research, productId, check: (object) => string[], minAds?: number }} args
 *   plus what the brief reads (ownAds, anglePick, concepts). minAds: how few ads the set may be
 *   cut to (see below); absent, nothing is cut.
 */
export async function writeAdsForTool(ctx, { kind, request = {}, research, productId, check, minAds = null, ...briefCtx }) {
  const meter = meterFor(ctx, "creative");
  const base = {
    research, productTitle: research?.sections?.product?.title || null,
    offer: readOfferRecord(ctx.conversation, { productId }), ownerAsked: request.owner_asked,
  };
  // ⚠️ A FIRST MENU'S BETS ARE PICKED BEFORE ANY AD IS WRITTEN (pickBets.js), knowing what the
  // owner has already seen from Blot. If the picking fails, the menu is written as before.
  const offered = kind === "menu" ? await offeredBefore(ctx, { productId }) : [];
  const picked = kind === "menu"
    ? await promptOnPickedBets({ ...base, count: adsToWrite({ ownAds: briefCtx.ownAds, research }).write, offered, forMenu: true }, { meter })
    : null;
  const prompt = picked || adWriterPrompt({ kind, ...base, offered, ...briefCtx });
  const written = await writeAdIdeas({ prompt, schema: SCHEMAS[kind], check, meter });
  const { firstFaults, faults } = written;
  let { object } = written;
  /**
   * ⚠️ AN AD STILL AT FAULT AFTER ITS REPAIRS LEAVES THE MENU; IT DOES NOT SEND THE SET ROUND AGAIN.
   * Harness 2026-10-02: one ad kept saying "6 a week" (the business delivers 6 videos in a week, a
   * turnaround, not a rate), the tool refused, the chat asked for a fresh set, and the same line
   * came back: five full write-and-repair cycles, 156s on one menu. The others had passed. When
   * enough are left for what the budget runs, they are the menu, and nothing at fault is shown.
   */
  if (faults.length && minAds) {
    const kept = withoutFaultedAds(object, check);
    if (kept && kept.ads.length >= minAds) {
      console.warn(`[ad writer] dropped ${object.ads.length - kept.ads.length} ad(s) still at fault after repairs:`, faults);
      object = kept;
    }
  }
  // Each refusal costs a repair (12-30s of Opus), and the writer's never reached a tool result,
  // so which checks drive the wait was invisible. Kept with the tools' own (checkRejections).
  if (firstFaults.length) {
    await recordCheckRejection({ supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation, tool: `ad_writer:${kind}`, errors: firstFaults });
  }
  // The chat heard the owner; the writer only read what was passed on.
  return { ...object, heard: request.heard ?? object.heard ?? null };
}

/** Said with a refusal on v2, since the model that reads it no longer writes the ads. */
export const WRITE_AGAIN = "Call the tool again and a fresh set is written.";
