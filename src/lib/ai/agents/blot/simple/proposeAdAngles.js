/**
 * propose_ad_angles — the ads, put to the owner before anything is planned.
 *
 * The one place a set of ads is written. Blot proposes every ad whole (angle, hook,
 * primary text, headline, and which picture it runs), the server checks the things that
 * are checkable, and what passes is recorded for the owner's go. Revisions come back
 * through the same door, so the record is always the set the owner is actually reading.
 *
 * ⚠️ IT RENDERS NOTHING. The reply is Blot's, in chat, with the owner's own images shown
 * as thumbnails — same precedent as the strategy's numbers. What this returns are facts.
 *
 * ⚠️ WHAT IT WILL NOT ACCEPT IS A PICTURE BLOT MADE UP. `picture_direction` carries the
 * OWNER's words about a shot and nothing else, verified against their messages here. The
 * repo has the scar: a picture described in chat and then generated from something else
 * collects agreement for an ad that never existed. Everything Blot decides about the shot
 * is decided by the art director at render time, from the angle, where it binds.
 */

import { tool } from "ai";
import { anglesInputSchema, MAX_ANGLE_ADS } from "@/lib/ads/campaignFlow/angles/anglesSchema";
import { persistAnglesVersion, readAnglesRecord } from "@/lib/ads/campaignFlow/angles/anglesRecord";
import { readResearch } from "@/lib/ads/campaignFlow/research/researchRecord";
import { repeatedLines } from "@/lib/ads/campaignFlow/strategy/checkCopy";
import { adLabelList } from "@/lib/ads/creative/adNumbering";
import { ownerWords, ownerReallySaid } from "./ownerQuote";

/** Which shared images this conversation actually has, so an ad can't name one that isn't there. */
const sharedAssetIds = (research) => new Set((research?.sections?.creatives?.shared || []).map((c) => c.asset_id).filter(Boolean));

/**
 * What doesn't hold up, as sentences Blot can act on. Empty when the set is sound.
 *
 * Deliberately short. A schema that rejects a set for a sentence one word too long loses
 * the whole thing, and the owner is the judge of the copy — these are the errors the
 * owner cannot see: an image that isn't theirs, two angles arguing the same case, a
 * direction attributed to them that they never gave.
 */
export function checkAngles({ ads, research, transcript }) {
  const errors = [];
  const available = sharedAssetIds(research);
  const said = ownerWords(transcript);

  ads.forEach((ad, i) => {
    const label = `Ad ${i + 1}`;
    if (ad.creative_source === "owner_asset" && !ad.asset_id) {
      errors.push(`${label} runs one of their finished ads, so it needs that image's asset_id.`);
    }
    if (ad.asset_id && !available.has(ad.asset_id)) {
      errors.push(`${label} names asset ${ad.asset_id}, which they have not shared in this conversation. Use one they shared or generate the picture.`);
    }
    // ⚠️ THE QUOTE GATE. A direction they never gave is honored literally at render time,
    // so an invented line here becomes a real ad nobody asked for.
    const asked = typeof ad.picture_direction === "string" ? ad.picture_direction.trim() : "";
    if (asked && !ownerReallySaid(said, asked)) {
      errors.push(`${label}'s picture_direction is not something the owner said. Leave it empty unless they asked for a specific picture, and copy their words when they did.`);
    }
  });

  const strategies = ads.map((a) => a.angle_strategy);
  const duplicated = [...new Set(strategies.filter((s, i) => strategies.indexOf(s) !== i))];
  if (duplicated.length) {
    errors.push(`Two ads attack the same buyer motivation (${duplicated.join(", ")}), so the test can't tell them apart. Give each ad its own.`);
  }

  return [...errors, ...repeatedLines({ ads })];
}

export function createProposeAdAnglesTool(ctx) {
  return tool({
    description:
      "Record the ads you are putting to the owner: every ad's angle, hook, primary text, headline and which "
      + `picture it runs. Pass the whole set, including on a revision, up to ${MAX_ANGLE_ADS} ads. Returns the `
      + "set as recorded, or fix_these when something doesn't hold up. It is kept only when recorded is true.",
    inputSchema: anglesInputSchema,
    execute: async ({ ads, change_summary: changeSummary }) => {
      const productId = ctx.mentionScope?.activeProductId || null;
      if (!ctx.supabase || !ctx.userId || !productId) {
        return JSON.stringify({ recorded: false, fix_these: ["No product is in focus for this campaign."] });
      }
      try {
        const research = readResearch(ctx.conversation, { productId });
        const fixThese = checkAngles({ ads, research, transcript: ctx.history || [] });
        if (fixThese.length) return JSON.stringify({ recorded: false, fix_these: fixThese });

        const saved = await persistAnglesVersion({
          supabase: ctx.supabase, userId: ctx.userId, conversationId: ctx.conversationId, conversation: ctx.conversation,
          productId, ads, changeSummary,
        });
        if (!saved.persisted) {
          return JSON.stringify({ recorded: false, fix_these: ["The ads could not be saved. Call propose_ad_angles again."] });
        }

        const record = readAnglesRecord(ctx.conversation, { productId });
        const theirs = ads.map((a, i) => (a.creative_source === "owner_asset" ? i : null)).filter((i) => i !== null);
        return JSON.stringify({
          recorded: true,
          version: record?.current || null,
          ad_count: ads.length,
          runs_their_own: theirs.length ? adLabelList(theirs) : null,
          say_to_user:
            "Put these to the owner now: one block per ad with its angle, its hook, the primary text and the "
            + "headline as they will run, and what picture it uses. Show a thumbnail for any ad running an image "
            + "of theirs. Ask what they would change.",
        });
      } catch (err) {
        console.error("[proposeAdAngles] failed:", err?.message || err);
        return JSON.stringify({ recorded: false, fix_these: ["Recording the ads failed. Call propose_ad_angles again."] });
      }
    },
  });
}
