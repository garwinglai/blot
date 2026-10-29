/**
 * The morning check: Opus, every live campaign, every day, ALL the data.
 *
 * ⚠️ IT SEES EXACTLY WHAT A FULL READ SEES. The request is built by the full read's own
 * buildReasonRequest (facts, plan, history, creative images, landing page) under the
 * same system prompt, so nothing is hidden from it, and in production both kinds of read
 * share one cached prefix. Only the JOB differs: the instructions at the end of the
 * message, the standing brief, and a small output schema.
 *
 * ⚠️ NO CODE DECIDES WHETHER TO ESCALATE. A hardcoded tripwire list only catches what we
 * thought to write down (owner's call, 2026-10-05). Opus decides by asking whether
 * today's full read would tell the owner anything different, and asks for one when unsure.
 *
 * Production entry: morningCheckFirst (the daily agent, via analyzeCampaign `morningCheck`).
 */

import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { buildReasonRequest, analyzerProviderOptions, ANALYZER_MAX_OUTPUT_TOKENS, ANALYZER_CHAIN } from "../onDemand/reason";
import { MorningCheckSchema } from "./morningCheckSchema";
import { MORNING_CHECK_JOB } from "./morningCheckJob";

/**
 * @param {object} facts      today's fact sheet (gatherFacts)
 * @param {object} reasonCtx  the same context a full read would get today
 * @param {object} brief      buildStandingBrief() of the last full read
 * @param {object} [opts]     { daysSinceBrief }
 * @returns {Promise<{ ok: boolean, check?: object, error?: string }>}
 */
export async function runMorningCheck(facts, reasonCtx, brief, { daysSinceBrief = null } = {}) {
  const { system, messages } = buildReasonRequest(facts, reasonCtx);
  const job = {
    type: "text",
    text: [
      MORNING_CHECK_JOB,
      `## YOUR LAST FULL READ${daysSinceBrief != null ? `, ${daysSinceBrief} day${daysSinceBrief === 1 ? "" : "s"} ago` : ""})`,
      JSON.stringify(brief, null, 2),
    ].join("\n\n"),
  };
  const msgs = [{ role: "user", content: [...messages[0].content, job] }];

  try {
    const { object } = await generateObjectWithFallback(ANALYZER_CHAIN, {
      schema: MorningCheckSchema,
      system,
      messages: msgs,
      maxOutputTokens: ANALYZER_MAX_OUTPUT_TOKENS,
      meter: reasonCtx.meter,
      providerOptionsFor: analyzerProviderOptions,
    });
    return { ok: true, check: object };
  } catch (err) {
    // ⚠️ A check that could not finish is NOT a quiet day. The caller must treat it as
    // an escalation, never as "nothing to report".
    return { ok: false, error: err?.message || String(err) };
  }
}
