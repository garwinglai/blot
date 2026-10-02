/**
 * The one ad writer: the chat's tools and the test script (creativeEval) both write ads here.
 *
 * ⚠️ ONE WRITER, SO A TEST ROUND PREDICTS A CAMPAIGN (owner call 2026-10-02). The test graded A−
 * and the dogfood B on the same brief, because the chat wrote its ads inside a 150k-token turn
 * that also held the old shot menu and the brand colors. Here the prompt is only the client, the
 * offer, what the owner asked for and the brief, and one refused set is sent back once, as the
 * chat used to.
 */
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { renderResearchBlock, RESEARCH_SCOPES } from "@/lib/ads/campaignFlow/prompt/renderResearchBlock";
import { renderOfferBlock } from "@/lib/ads/campaignFlow/prompt/renderOfferBlock";
import { renderAdWriterBrief } from "@/lib/ads/campaignFlow/prompt/phaseBrief";

/** The whole prompt, by job ("menu", "more", "typed"; see renderAdWriterBrief). Pure. */
export function adWriterPrompt({ kind = "menu", research, productTitle = null, offer = null, ownerAsked = null, ...briefCtx }) {
  const asked = String(ownerAsked || "").trim();
  return [
    renderResearchBlock(research, { productTitle, scope: RESEARCH_SCOPES.CREATIVE, creativeV2: true }),
    renderOfferBlock(offer),
    asked ? `[THE OWNER ASKED] What they said in this chat about the ads, in their words: "${asked}"` : null,
    renderAdWriterBrief(kind, { research, ...briefCtx }),
  ].filter(Boolean).join("\n\n");
}

/**
 * Writes, checks, and sends a refused set back once.
 * @param {{ prompt: string, schema: import("zod").ZodTypeAny, check: (object) => string[], meter?: object }} args
 * @returns {Promise<{ object, firstFaults: string[], faults: string[] }>} faults are what is still wrong after the rewrite
 */
export async function writeAdIdeas({ prompt, schema, check, meter = null }) {
  const call = (messages) => generateObjectWithFallback("analysis", {
    schema, messages, maxOutputTokens: 16000,
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "high" } },
    ...(meter ? { meter } : { unmetered: "ad idea writer" }),
  }, "claude-opus");
  let { object } = await call([{ role: "user", content: prompt }]);
  const firstFaults = check(object);
  if (!firstFaults.length) return { object, firstFaults, faults: [] };
  ({ object } = await call([
    { role: "user", content: prompt },
    { role: "assistant", content: JSON.stringify(object) },
    { role: "user", content: `That set was sent back: ${JSON.stringify({ recorded: false, fix_these: firstFaults })}\nSend the whole set again with every one fixed.` },
  ]));
  return { object, firstFaults, faults: check(object) };
}
