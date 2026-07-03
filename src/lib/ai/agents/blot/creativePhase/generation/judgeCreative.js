/**
 * judgeCreative — the quality gate. One vision LLM call that looks at a
 * generated ad image (+ its copy + brief) and rules whether it clears the bar
 * to run. The enforcement point for the no-slop / honest-failure contract:
 * callers retry a fail ONCE, then leave the box OPEN rather than ship a weak ad.
 *
 * The verdict is composed DETERMINISTICALLY from the LLM's judgments: an ad
 * passes only if the product is faithful AND there is no slop AND it executes
 * the brief. copy_ok is surfaced but does NOT gate — copy is editable in the
 * form; a warped product or slop is not. (CLAUDE.md: deterministic decision over
 * an LLM-invented pass flag; the LLM supplies the judgments, we compose the gate.)
 *
 * Never throws: on a flaky/timed-out call it returns pass=true (fail-open) so a
 * judge outage degrades to "ship it", never to "block every ad". Returns
 * { pass, reasoning, fix_hint, judged }. judged=false marks the fail-open case.
 */

import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai";
import { buildJudgePrompt } from "./buildJudgePrompt";

const JUDGE_TIMEOUT_MS = 30000;

// Default-on kill switch (CLAUDE.md pattern). Set CREATIVE_JUDGE_ENABLED=false
// to ship every generation unjudged (the pre-judge behavior).
export function isJudgeEnabled() {
  return process.env.CREATIVE_JUDGE_ENABLED !== "false";
}

export const judgeVerdictSchema = z.object({
  reasoning: z.string().min(10)
    .describe("What you see in the image, then your ruling. Concrete — name the specific flaw if any."),
  product_faithful: z.boolean()
    .describe("The real product is present, recognizable, and undistorted. HARD gate."),
  no_slop: z.boolean()
    .describe("Clean, professional, free of AI slop (garbled text, malformed limbs, warped geometry, gradient mush). HARD gate."),
  executes_brief: z.boolean()
    .describe("The scene argues this angle rather than being a generic hero shot. Soft gate."),
  copy_ok: z.boolean()
    .describe("Copy leads with the hook, sounds human, no mechanical filler. Advisory — does NOT gate."),
  fix_hint: z.string().nullable()
    .describe("If anything failed, ONE concrete one-sentence fix for the next generation. null when it passes."),
});

export async function judgeCreative({ angle = null, product = null, copy = null, imageUrl }) {
  if (!imageUrl) return { pass: true, reasoning: null, fix_hint: null, judged: false };
  try {
    const prompt = buildJudgePrompt({ angle, product, copy });
    const content = [
      { type: "text", text: prompt },
      { type: "image", image: imageUrl },
    ];
    const callPromise = generateObjectWithFallback("chat", {
      schema: judgeVerdictSchema,
      messages: [{ role: "user", content }],
      temperature: 0.2, // a judge should be consistent, not creative
    });
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error("judge_timeout")), JUDGE_TIMEOUT_MS),
    );
    const { object } = await Promise.race([callPromise, timeoutPromise]);
    // Deterministic gate: faithful product + no slop + on-brief. copy_ok advisory.
    const pass = object.product_faithful === true
      && object.no_slop === true
      && object.executes_brief === true;
    return {
      pass,
      reasoning: object.reasoning || null,
      fix_hint: pass ? null : (object.fix_hint || null),
      judged: true,
    };
  } catch (err) {
    // Fail OPEN: a judge outage must never block every ad. Log and ship.
    console.warn("[judgeCreative] failed, shipping unjudged:", err?.message, { angle: angle?.label });
    return { pass: true, reasoning: null, fix_hint: null, judged: false };
  }
}
