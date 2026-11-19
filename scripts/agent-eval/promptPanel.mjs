/**
 * Shared by the prompt comparisons (promptCompare.mjs, promptCompareLive.mjs): the deterministic
 * contract checks every read must pass, and the blind three-way panel.
 */

import { z } from "zod";

import { readFindings } from "@/lib/ads/report/readFindings";

/** Deterministic contract checks: what the code downstream needs from any read. */
export function contract(read, splitRead) {
  // A saved read already has its verdict lifted into `headline` (reason.js coerce).
  const split = read.headline ? { headline: read.headline, body: read.body || "" } : splitRead(read.body || "");
  const parsed = readFindings(split.body);
  return {
    verdict: split.headline || null,
    verdictChars: (split.headline || "").length,
    // Findings format: null means the body is an essay (the old prompt) or drifted off format.
    findingsFormat: parsed != null,
    findings: parsed ? parsed.findings.map((f) => `${f.topic}/${f.severity}: ${f.point}`) : [],
    // Which of Next/Spend/Funnel it wrote, and whether one leaked into the lifted verdict.
    glance: parsed ? Object.keys(parsed.glance) : [],
    glanceInVerdict: /^\*{0,2}(Next|Spend|Funnel):/im.test(split.headline || ""),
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

const PANEL = `Three analysts each wrote a read of the same ad campaign on the same day, from the same data. You are judging them for an owner-operator spending real money who has a few minutes to read. Each read sits under blocks the report draws from the same data: spend, results and cost per result, results by day, the funnel table against normal bands, which rates beat or miss their band, and the landing page fixes as cards on the owner's board. A read that leaves those numbers to the blocks is not missing them. Some reads are an essay and some are a short list of findings, each with a one-line point and a few sentences of why, and some add Next, Spend and Funnel lines that the report shows beside the summary and those blocks. Judge what each tells the owner, not its shape or length.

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
  // The model answers "READ X" as often as "X", and the exact match dropped those grades.
  return object.reads.map((g) => ({ ...g, who: order[labels.indexOf(String(g.label).replace(/^READ\s+/i, "").trim())]?.who }));
}

