/**
 * The v2 tools' ads, written by writeAdIdeas instead of by the chat turn that called them.
 *
 * Each returns the input the tool used to receive from the model ({ ads, buyer_read, ... }), so
 * everything after it (numbering, checks, saving, the assembled message) runs unchanged. The
 * tool's own checks still run on what comes back: the `check` here only decides whether the
 * writer gets its one rewrite.
 */
import { adWriterPrompt, writeAdIdeas } from "@/lib/ads/creative/v2/writeAdIdeas";
import { ideasInputSchema, moreIdeasInputSchema, typedIdeasInputSchema } from "@/lib/ads/creative/v2/ideaSchema";
import { readOfferRecord } from "@/lib/ads/campaignFlow/offer/offerRecord";
import { meterFor } from "@/lib/billing/credits";

const SCHEMAS = { menu: ideasInputSchema, more: moreIdeasInputSchema, typed: typedIdeasInputSchema };

/**
 * @param {object} ctx the tool's ctx
 * @param {{ kind: "menu"|"more"|"typed", request: { heard?, owner_asked? }, research, productId, check: (object) => string[] }} args
 *   plus what the brief reads (ownAds, anglePick, concepts)
 */
export async function writeAdsForTool(ctx, { kind, request = {}, research, productId, check, ...briefCtx }) {
  const prompt = adWriterPrompt({
    kind, research, productTitle: research?.sections?.product?.title || null,
    offer: readOfferRecord(ctx.conversation, { productId }), ownerAsked: request.owner_asked, ...briefCtx,
  });
  const { object } = await writeAdIdeas({ prompt, schema: SCHEMAS[kind], check, meter: meterFor(ctx, "creative") });
  // The chat heard the owner; the writer only read what was passed on.
  return { ...object, heard: request.heard ?? object.heard ?? null };
}

/** Said with a refusal on v2, since the model that reads it no longer writes the ads. */
export const WRITE_AGAIN = "Call the tool again and a fresh set is written.";
