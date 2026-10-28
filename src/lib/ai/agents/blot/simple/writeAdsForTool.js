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
import { writerDeadline } from "@/lib/ai/agents/blot/imageTools/turnClock";
import { recordCheckRejection } from "@/lib/ads/campaignFlow/checkRejections";
import { offeredBefore } from "@/lib/ads/creative/v2/offeredBefore";
import { findAngles } from "@/lib/ads/creative/v2/findAngles";
import { adsToWrite, menuLines } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { MORE_IDEAS } from "@/lib/ads/creative/v2/ideaSchema";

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
  // ⚠️ THE ANGLES ARE FOUND BEFORE THE FACTS ARE READ (owner call 2026-10-26, findAngles.js): with
  // Business Context in view, 93% of angles were its lines said back. Typed angles are the owner's own.
  const fresh = kind === "menu" || kind === "more";
  const offered = fresh ? await offeredBefore(ctx, { productId }) : [];
  const angles = fresh ? await findAngles({
    research, ownerAsked: request.owner_asked, offered, meter,
    count: kind === "more" ? MORE_IDEAS : adsToWrite({ ownAds: briefCtx.ownAds, research }).write,
    alreadyMade: kind === "more" ? menuLines(briefCtx.anglePick, briefCtx.concepts) : [],
  }) : null;
  const prompt = adWriterPrompt({ kind, ...base, offered, angles, ...briefCtx });
  const written = await writeAdIdeas({ prompt, schema: SCHEMAS[kind], check, research, meter, deadline: writerDeadline(ctx) });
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
  // What is still wrong on the ads that stay: the checks on what is kept, and the judge's findings
  // (or that it had no time), which no check repeats. The tool says them; it never refuses.
  const checked = new Set(check(written.object));
  const leftover = [...new Set([...check(object), ...faults.filter((f) => !checked.has(f))])];
  // The chat heard the owner; the writer only read what was passed on.
  return { ...object, heard: request.heard ?? object.heard ?? null, leftover };
}

/**
 * ⚠️ A WRITTEN SET IS NEVER REFUSED (owner call 2026-10-11). Refusing sent the chat back for a fresh
 * set from scratch, each one ~150s of Opus with new nits of its own: a 10.7-minute angle step, four
 * menus written and none shown. What the writer could not fix in its own rounds goes to the owner
 * as a line to check, beside the set. Pure.
 */
export function withNotes(result, notes = []) {
  const lines = [...new Set(notes)].filter(Boolean);
  if (!lines.length) return result;
  return { ...result, say_nothing_more: false, check_these: lines, say: "Under the menu, tell the owner in one short plain line which ad to read closely and why. Nothing else." };
}
