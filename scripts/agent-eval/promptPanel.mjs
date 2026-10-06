/**
 * Shared by the prompt comparisons (promptCompare.mjs, promptCompareLive.mjs): the deterministic
 * contract checks every read must pass, and the blind three-way panel.
 */

import { z } from "zod";

const SPINE = ["## Can you trust this", "## What it's costing", "## Where it's leaking", "## Against your plan", "## Which ads are working", "## Since your last changes"];


/** Deterministic contract checks: what the code downstream needs from any read. */
export function contract(read, splitRead) {
  // A saved read already has its verdict lifted into `headline` (reason.js coerce).
  const headline = read.headline || splitRead(read.body || "").headline;
  const headings = [...(read.body || "").matchAll(/^## .+$/gm)].map((m) => m[0].trim());
  const offList = headings.filter((h) => !SPINE.includes(h));
  const order = headings.filter((h) => SPINE.includes(h)).map((h) => SPINE.indexOf(h));
  return {
    verdict: headline || null,
    verdictChars: (headline || "").length,
    offListHeadings: offList,
    inOrder: order.every((v, i) => i === 0 || v > order[i - 1]),
    bodyChars: (read.body || "").length,
    recs: (read.recommendations || []).map((r) => `${r.urgency}: ${r.title}`),
    advisories: (read.advisories || []).map((a) => `${a.kind}: ${a.title}`),
  };
}

const PanelSchema = z.object({
  reads: z.array(z.object({
    label: z.string(),
    missed_points: z.array(z.string()), // decision points BOTH other reads make that this one does not
    best_for_owner_rank: z.number(), // 1 = most useful to the owner
    why: z.string(),
  })),
});

const PANEL = `Three analysts each wrote a read of the same ad campaign on the same day, from the same data. You are judging them for an owner-operator spending real money who has a few minutes to read.

For each read:
1. missed_points: decision points that BOTH of the other two reads make and this one does not. A decision point changes what the owner does or how soon: a move, its urgency, a new problem, money at risk, a call that can now be made. Extra detail or explanation is not a decision point. Only list a point if both others make it.
2. best_for_owner_rank: 1 to 3, 1 being the read you would most want to hand the owner. Judge correctness, clarity, whether it says what to do and why, and whether it reads like a sharp person rather than a form.
3. why: one or two sentences.`;

export async function panel(reads, { meter, generateObjectWithFallback }) {
  const order = [...reads].sort(() => Math.random() - 0.5);
  const labels = ["X", "Y", "Z"];
  const content = [PANEL, ...order.map((r, i) => `## READ ${labels[i]}\n${JSON.stringify({
    written_read: r.read.body, verdict: r.read.composite_health, recommendations: r.read.recommendations, advisories: r.read.advisories,
  }, null, 2)}`)].join("\n\n");
  const { object } = await generateObjectWithFallback("analysis", { schema: PanelSchema, messages: [{ role: "user", content }], maxOutputTokens: 6000, meter });
  return object.reads.map((g) => ({ ...g, who: order[labels.indexOf(g.label)]?.who }));
}

