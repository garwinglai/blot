/**
 * A schema Anthropic's native structured output accepts, checked against the full Zod schema after.
 *
 * ⚠️ OPUS 4.8 WAS ANSWERING IN THE WRONG SHAPE ON EVERY CREATIVE CALL (2026-10-10). @ai-sdk/anthropic
 * 3.0.38 does not know "claude-opus-4-8" or "claude-sonnet-4-6", so it treats them as models with
 * no native structured output and asks through a JSON tool. With thinking on, that tool cannot be
 * forced, and Opus came back as {"bet": {...}} in about 2s: a schema miss, then a whole second call
 * on the fallback model. The ad ideas were written by the fallback, at twice the wait.
 *
 * Native output decodes against the schema, so the shape cannot miss. It refuses minItems above 1
 * ("minItems [6, ∞] not supported") and any maxItems ("property 'maxItems' is not supported", the
 * carousel schema), so those are taken off what Anthropic sees and kept in the validation: an answer
 * with too few or too many items is still a schema miss, as before. Number bounds are refused the
 * same way ("exclusiveMinimum is not supported", "for 'integer' type, maximum, minimum are not
 * supported", the benchmark estimate) and kept the same way.
 */
import { jsonSchema, zodSchema } from "ai";

/** The JSON Schema with every array bound Anthropic refuses taken off. Pure. */
export function relaxForAnthropic(node) {
  if (Array.isArray(node)) return node.map(relaxForAnthropic);
  if (!node || typeof node !== "object") return node;
  const out = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, relaxForAnthropic(v)]));
  if (out.minItems > 1) delete out.minItems;
  delete out.maxItems;
  for (const bound of ["minimum", "maximum", "exclusiveMinimum", "exclusiveMaximum"]) delete out[bound];
  return out;
}

export function nativeObjectSchema(schema) {
  const full = zodSchema(schema);
  return jsonSchema(async () => relaxForAnthropic(await full.jsonSchema), { validate: (value) => full.validate(value) });
}

/** The provider options with native structured output switched on for Anthropic. Pure. */
export function withNativeOutput(providerOptions) {
  return { ...providerOptions, anthropic: { ...providerOptions?.anthropic, structuredOutputMode: "outputFormat" } };
}
