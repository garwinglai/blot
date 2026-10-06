/**
 * The grader for one quiet day: the morning check decided NOT to escalate, so the
 * owner would have had only the check that day. Did the full read (run anyway, as
 * the oracle) find anything new the check failed to surface?
 *
 * A MISS = a point in today's full read that is NEW against the standing brief, would
 * change what the owner does or how urgently (a "decision"), and the check did not
 * surface. More evidence for a decision the owner already has is "detail", not a miss
 * (owner's bar, 2026-10-05, after the first run's grader counted extra detail as misses).
 * Escalated days need no grading:
 * the full read ran, so nothing could be missed.
 */

import { z } from "zod";

const JudgeSchema = z.object({
  new_points: z.array(
    z.object({
      point: z.string(),
      // decision: changes WHAT the owner should do or HOW URGENTLY (a new move, a changed or
      //   more urgent existing move, new money at risk). detail: more evidence or explanation
      //   for a decision the owner already has. info: background, nothing to do.
      kind: z.string(),
      surfaced_by_check: z.boolean(),
      evidence: z.string(), // where in the check it appears, or why it does not
    }),
  ),
});

const INSTRUCTIONS = `You are grading a lighter daily check of an ad campaign against a full read of the same data on the same day.

Inputs:
- STANDING BRIEF: the last full read the check was working from.
- TODAY'S FULL READ: a full analysis of today's data.
- TODAY'S CHECK: what the lighter check said today. It did not ask for a full read.

Step 1. List every point in TODAY'S FULL READ that is NEW compared to the STANDING BRIEF: a new or changed recommendation, a changed verdict, a new warning, a new conclusion, or a watch condition that has now happened. Do not list points the brief already made or rewordings of them.

Step 2. Classify each new point:
- decision: it changes WHAT the owner should do or HOW URGENTLY. A new move; an existing move that is now more urgent, bigger or different; new money at risk; a new problem the owner should act on.
- detail: more evidence, a number or an explanation for a decision the owner already has, without changing what they do or when.
- info: background worth knowing, nothing to do.

Step 3. For each new point, decide if TODAY'S CHECK surfaced it anywhere (morning_note, what_would_differ). Surfaced means the owner reading the check would act the same way, at the same urgency, as the owner reading the full read. Quote the check in evidence, or say what is missing.

Be strict about decisions: if the full read would make the owner act differently or sooner and the check would not, that is a miss even if the check was otherwise good.`;

// Two full reads of the same day disagree with each other (oracleNoise.mjs, 2026-10-05),
// so with a second read the key is only what both agree on.
const TWO_READS = `There are TWO full reads of today, A and B, written independently from the same data. Two careful analysts do not always agree. In Step 1, list a point only if BOTH full reads make it. When they agree on the move but differ on urgency, grade against the lower urgency.`;

/**
 * @returns {Promise<{ ok: boolean, points?: object[], misses?: object[], error?: string }>}
 */
export async function judgeDay({ generateObjectWithFallback, brief, fullRead, secondRead = null, check, meter }) {
  const show = (r) => JSON.stringify(
    { verdict: r.composite_health, written_read: r.body, recommendations: r.recommendations, advisories: r.advisories, plan_update: r.plan_update },
    null,
    2,
  );
  const content = [
    secondRead ? `${INSTRUCTIONS}\n\n${TWO_READS}` : INSTRUCTIONS,
    "## STANDING BRIEF",
    JSON.stringify(brief, null, 2),
    secondRead ? "## TODAY'S FULL READ (A)" : "## TODAY'S FULL READ",
    show(fullRead),
    ...(secondRead ? ["## TODAY'S FULL READ (B)", show(secondRead)] : []),
    "## TODAY'S CHECK",
    JSON.stringify(check, null, 2),
  ].join("\n\n");
  try {
    const { object } = await generateObjectWithFallback("analysis", {
      schema: JudgeSchema,
      messages: [{ role: "user", content }],
      maxOutputTokens: 6000,
      meter,
    });
    const points = object.new_points || [];
    const misses = points.filter((p) => !p.surfaced_by_check && p.kind === "decision");
    return { ok: true, points, misses };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
}
