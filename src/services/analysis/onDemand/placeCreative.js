/**
 * Every creative move names the ad set its new ad joins, and Blot is the one who picks it.
 *
 * ⚠️ A CREATIVE CARD WITHOUT AN AD SET IS HALF A RECOMMENDATION. It used to ship at campaign
 * level and send the owner into chat to be asked "which ad set?", which is the decision they
 * hired Blot to make. The prompt requires the ad set; when the read still leaves it out on a
 * campaign with several, this asks Blot again for that one fact.
 *
 * ⚠️ NO RULE PICKS IT. "The ad set with the most spend" would be code making a judgment about
 * the campaign. The second ask runs on the full read's own request (same facts, images and
 * history, the morning check's pattern), so the choice comes from the same evidence as the
 * move itself. It is NOT cached (the analyzer prompt deliberately is not, see reason.js), so
 * each ask pays full input price, about $0.10-0.15 in the 2026-10-28 runs. It only runs when
 * the read left the ad set out, which the prompt now asks it never to do.
 *
 * If that ask fails, the moves go on unplaced and the guard drops them, loudly. A card that
 * cannot say where the ad goes is not shown.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { anchorsToAdSet } from "@/lib/ads/actions/registry";
import { buildReasonRequest, analyzerProviderOptions, ANALYZER_MAX_OUTPUT_TOKENS, ANALYZER_CHAIN } from "./reason";

const PlacementSchema = z.object({
  placements: z.array(z.object({
    move: z.number(), // the number given to the move in the job below
    target_ref: z.string(), // "adset:N"
    why: z.string(), // one sentence: why this ad set, from the facts
  })),
});

/** The ad set a move's ref lands in, or null: an ad set ref directly, an ad ref by its parent. */
export function landingAdSet(ref, facts) {
  const [kind, idxStr] = String(ref || "").split(":");
  const idx = Number.parseInt(idxStr, 10);
  const adsets = facts.ad_sets || [];
  if (kind === "adset") return adsets[idx]?.id ? adsets[idx] : null;
  if (kind === "ad") return adsets.find((as) => as.ref === facts.ads?.[idx]?.adset_ref) || null;
  return null;
}

/** Indexes of the creative moves that do not yet say which ad set, on a campaign with a choice. */
export function unplacedCreative(recs, facts) {
  if ((facts.ad_sets || []).length < 2) return [];
  return recs.flatMap((r, i) => (anchorsToAdSet(r.action_type) && !landingAdSet(r.target_ref, facts) ? [i] : []));
}

const job = (recs, idxs) => [
  "## ONE DECISION LEFT",
  "Your read recommended new creative without naming its ad set. This campaign has more than one, and the owner needs the whole recommendation. For each move below, choose from `ad_sets` (target_ref \"adset:N\"): for refresh_creative, the ad set the new ad joins; for test_new_angle, the ad set whose audience and settings the new ad set copies. Give the reason in one sentence grounded in the facts, the way you would explain it to the owner. The owner reads that sentence, so call the ad set by its name, never its ref.",
  ...idxs.map((i, n) => `${n + 1}. ${recs[i].action_type}, ${recs[i].title}: ${recs[i].why}`),
].join("\n\n");

/**
 * @returns {Promise<Array>} the recommendations, with creative moves placed where Blot chose
 */
export async function placeCreativeMoves(recs, facts, reasonCtx, { generate = generateObjectWithFallback } = {}) {
  const idxs = unplacedCreative(recs, facts);
  if (!idxs.length) return recs;

  const { system, messages } = buildReasonRequest(facts, reasonCtx);
  const msgs = [{ role: "user", content: [...messages[0].content, { type: "text", text: job(recs, idxs) }] }];
  // Twice, like reason(): a dropped call or an unusable answer would cost the owner a sound move.
  let lastError = "no usable ad set in the answer";
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { object } = await generate(ANALYZER_CHAIN, {
        schema: PlacementSchema,
        system,
        messages: msgs,
        maxOutputTokens: ANALYZER_MAX_OUTPUT_TOKENS,
        meter: reasonCtx.meter,
        providerOptionsFor: analyzerProviderOptions,
      });
      const out = [...recs];
      for (const p of object.placements || []) {
        const i = idxs[p.move - 1];
        // Skip one already placed on the first try, so its reason is not added twice.
        if (i == null || landingAdSet(out[i].target_ref, facts) || !landingAdSet(p.target_ref, facts)) continue;
        out[i] = { ...out[i], target_ref: p.target_ref, why: p.why ? `${out[i].why} ${p.why}` : out[i].why };
      }
      if (unplacedCreative(out, facts).length === 0) return out;
      recs = out; // keep what was placed, ask again for the rest
    } catch (err) {
      lastError = err?.message || String(err);
    }
  }
  console.warn(`[placeCreative] could not place ${unplacedCreative(recs, facts).length} creative move(s): ${lastError}`);
  return recs;
}
