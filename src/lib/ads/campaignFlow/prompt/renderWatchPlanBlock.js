/**
 * The watch plan on record, stretch by stretch, as the owner reads it.
 *
 * Blot writes WATCH_PLAN_MARKER where the plan belongs in the blueprint and this fills it,
 * on the stream and in the saved message, so what the owner agrees to is the plan the
 * daily read follows rather than a retelling of it. Pure.
 */
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";
import { currentStrategy } from "../strategy/strategyRecord";

export const WATCH_PLAN_MARKER = "{{watch_plan}}";

const KIND = { setup: "Setup", delivery: "Spending", data: "Data" };

/** "Each angle has 25" reads as "if each angle has 25", and "CPM doubles" keeps its capitals. */
const clause = (text) => {
  const t = stripBannedFromText(String(text || "").trim()).replace(/[.]$/, "");
  return t.length > 1 && t[1] === t[1].toLowerCase() ? t[0].toLowerCase() + t.slice(1) : t;
};

const sentence = (text) => {
  const t = stripBannedFromText(String(text || "").trim());
  return /[.!?]$/.test(t) ? t : `${t}.`;
};

export function renderWatchPlanBlock(strategyRecord) {
  const plan = currentStrategy(strategyRecord)?.strategy?.watch_plan;
  if (!plan?.length) return "";
  return plan.map((s) => [
    `**${stripBannedFromText(s.stretch)}**`,
    sentence(s.watch),
    ...(s.triggers || []).map((t) => `- ${KIND[t.kind] || "Watch"}: if ${clause(t.condition)}, ${clause(t.action)}.`),
  ].join("\n")).join("\n\n");
}
