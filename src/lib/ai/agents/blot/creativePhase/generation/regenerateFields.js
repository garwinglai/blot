/**
 * Partial-regen generator. Used by `apply_field_revision` when the user
 * explicitly asks to regenerate specific fields ("regenerate the hook").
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

const PER_REGEN_TIMEOUT_MS = 30_000;

// Per-field structural schemas — char caps match Meta's API hard limits
// (META_LIMITS[*].api_max). Display thresholds (yellow zone) are flagged
// in the editor UI, not rejected by the schema.
//
// Slot-architecture note: regenerating primary_text via this path produces
// a flat string with no slot breakdown. The caller (applyFieldRevision)
// nulls out creative.primary_text_breakdown when this field is replaced,
// so downstream code doesn't treat a stale breakdown as authoritative.
// Full re-roll (regenerateAd) is the path that produces a fresh slot
// structure.
const FIELD_SCHEMAS = {
  headline: z.string().min(3).max(META_LIMITS.headline.api_max),
  primary_text: z.string().min(20).max(META_LIMITS.primary_text.api_max),
  description: z.string().min(0).max(META_LIMITS.description.api_max),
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
  const product = plan?.plan_data?.product || null;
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
