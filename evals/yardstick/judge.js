/**
 * The blind judge. `score` grades one run on its own; `compare` puts two versions of Blot side
 * by side as X and Y and asks twice with the order swapped, so a judge that favors whichever
 * comes first cannot pick the winner: a split verdict is a tie.
 */
import fs from "node:fs";
import { z } from "zod";
import { generateObjectWithFallback } from "@/lib/ai/core/router";
import { renderTranscript } from "./transcript";
import { RUBRIC, KEYS, briefFor } from "./rubric";

const scores = z.object(Object.fromEntries(KEYS.map((k) => [k, z.number().nullable().describe(RUBRIC[k])])));
const scoreSchema = z.object({ worst_moment: z.string(), why: z.string(), scores });
const compareSchema = z.object({ x_worst: z.string(), y_worst: z.string(), why: z.string(), x: scores, y: scores, winner: z.enum(["X", "Y", "tie"]) });

const images = (run) => (run.images || []).slice(0, 6).filter((i) => fs.existsSync(i.file)).map((i) => ({ type: "image", image: fs.readFileSync(i.file) }));

async function ask(schema, parts) {
  const { object } = await generateObjectWithFallback("analysis", {
    native: true, schema, maxOutputTokens: 8000,
    messages: [{ role: "user", content: parts }],
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: "medium" } },
    unmetered: "yardstick judge",
  }, "claude-opus");
  return object;
}

const runText = (label, run) => `## ${label}\n${renderTranscript(run.turns)}\n(${run.images?.length || 0} ad image(s) attached for ${label}${run.stopped ? `. Ended: ${run.stopped}` : ""})`;

export async function scoreRun(run, scenario) {
  return ask(scoreSchema, [{ type: "text", text: `${briefFor(scenario, run.facts, run.campaign)}\n\n${runText("THE CONVERSATION", run)}` }, ...images(run)]);
}

/** One blind look, with `first` shown as X. */
async function look(first, second, scenario) {
  return ask(compareSchema, [
    { type: "text", text: `${briefFor(scenario, first.facts, first.campaign)}\n\nTwo versions of Blot had this conversation. Compare them.\n\n${runText("X", first)}` }, ...images(first),
    { type: "text", text: runText("Y", second) }, ...images(second),
  ]);
}

/** The verdict after both orders: "a", "b" or "tie". Pure. */
export function settle(firstLook, swappedLook) {
  const one = firstLook.winner === "X" ? "a" : firstLook.winner === "Y" ? "b" : "tie";
  const two = swappedLook.winner === "X" ? "b" : swappedLook.winner === "Y" ? "a" : "tie";
  return one === two ? one : "tie";
}

export async function compareRuns(a, b, scenario) {
  const [ab, ba] = await Promise.all([look(a, b, scenario), look(b, a, scenario)]);
  return { verdict: settle(ab, ba), a: ab.x, b: ab.y, why: ab.why, swappedWhy: ba.why };
}
