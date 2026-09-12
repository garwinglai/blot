/**
 * Partial-regen generator. Used by `propose_ad_regeneration` (and the per-row
 * redraft button behind it) when the user asks to redraft specific fields.
 *
 * Produces ONE strong value per requested field (matching the single-field
 * shape used by the batch generator). Variants were removed across the
 * pipeline because they tripled generation time + failure surface while
 * users almost always shipped the top pick.
 *
 * Architecture: chat LLM provides INTENT (which fields), this function
 * provides PRODUCTION (the actual copy). Same separation runBatch uses.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { buildBrandKit } from "@/lib/brand/buildBrandKit";
import { buildCreativePhaseContext } from "../buildCreativePhaseContext";
import { buildRegenFieldPrompt } from "./buildRegenFieldPrompt";
import { META_CTAS } from "./singleAdSchema";
import { META_LIMITS } from "./metaLimits";
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";
import { getPlanProductForCreative } from "@/lib/ads/plan/planAccessors";

const PER_REGEN_TIMEOUT_MS = 30_000;

// Per-field structural schemas — char caps match Meta's API hard limits
// (META_LIMITS[*].api_max). Display thresholds (yellow zone) are flagged
// in the editor UI, not rejected by the schema.
//
// Slot-architecture note: regenerating primary_text via this path produces
// a flat string with no slot breakdown, so a stored breakdown no longer maps
// to the text. Callers that persist this value clear
// creative.primary_text_breakdown alongside it; a full cohort build
// (generateSingleAd) is what produces a fresh slot structure.
/**
 * ⚠️ CAPPED AT display_max, THE SAME AS generateSingleAd. This is the SECOND
 * producer of the same three fields, and it had the api_max caps the build path
 * has now dropped. Left alone, "rewrite the primary text" would have quietly
 * handed back a 260-character body that truncates on the feed, on a creative whose
 * original copy was constrained to fit — a fix that holds on the way in and leaks
 * on every edit afterwards.
 */
const FIELD_SCHEMAS = {
  headline: z.string().min(3).max(META_LIMITS.headline.display_max),
  primary_text: z.string().min(20).max(META_LIMITS.primary_text.display_max),
  description: z.string().min(0).max(META_LIMITS.description.display_max),
  cta: z.enum(META_CTAS),
};

function buildPartialSchema(fields) {
  const shape = {};
  for (const f of fields) {
    if (FIELD_SCHEMAS[f]) shape[f] = FIELD_SCHEMAS[f];
  }
  shape.reasoning = z.string().min(20)
    .describe("Why these choices match the angle, voice anchors, and existing fields.");
  return z.object(shape);
}

/**
 * Regenerate a subset of fields on an existing ad, returning one strong
 * value per requested field.
 *
 * @returns {Promise<{ values: Object, reasoning: string }>}
 *   values is { [fieldKey]: string } for each requested field.
 */
export async function regenerateFields({ supabase, userId, plan, creative, fields, priorAdsInAngle = [] }) {
  if (!Array.isArray(fields) || fields.length === 0) {
    throw new Error("regenerateFields: fields must be a non-empty array");
  }
  const known = fields.filter((f) => FIELD_SCHEMAS[f]);
  if (known.length === 0) {
    throw new Error("regenerateFields: no known fields in request");
  }

  const brandKit = await buildBrandKit(supabase, userId);
  const product = getPlanProductForCreative(plan?.plan_data);
  const ctx = await buildCreativePhaseContext({
    supabase, userId, brandKit, plan, product, proposed: null,
  });

  const prompt = buildRegenFieldPrompt({
    ctx,
    angle: creative.angle || { label: "Unspecified" },
    adIndex: creative.ad_index,
    currentCreative: creative,
    fieldsToRegen: known,
    priorAdsInAngle,
  });

  const schema = buildPartialSchema(known);

  const callPromise = generateObjectWithFallback("chat", {
    schema,
    prompt,
    temperature: 0.7,
  });
  const timeoutPromise = new Promise((_, reject) =>
    setTimeout(() => reject(new Error("regen_field_timeout")), PER_REGEN_TIMEOUT_MS),
  );

  const { object } = await Promise.race([callPromise, timeoutPromise]);

  const values = {};
  for (const f of known) {
    if (object[f] == null) continue;
    // Strip AI punctuation from copy fields; leave cta (an enum) as-is.
    values[f] = f === "cta" ? object[f] : stripBannedFromText(object[f]);
  }
  return { values, reasoning: object.reasoning || "" };
}
