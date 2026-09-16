/**
 * The watch plan on record, stretch by stretch, as a timeline the owner reads.
 *
 * Blot writes WATCH_PLAN_MARKER where the plan belongs and this fills it, on the stream
 * and in the saved message, so what the owner agrees to is the plan the daily read
 * follows rather than a retelling of it. Pure.
 */
import { clean, fence, heading, join, sentence } from "./strategyDoc/docFormat";

export const WATCH_PLAN_MARKER = "{{watch_plan}}";

const KIND = { setup: "Setup problem", delivery: "Spending problem", data: "Results" };

/** "An ad is rejected" reads as "If an ad is rejected", and "CPM doubles" keeps its capitals. */
const when = (text) => {
  const t = clean(text).replace(/[.]$/, "").replace(/^if\s+/i, "");
  if (!t) return "";
  return `If ${t.length > 1 && t[1] === t[1].toLowerCase() ? t[0].toLowerCase() + t.slice(1) : t}`;
};

export function renderWatchPlanBlock(ctx) {
  const plan = ctx?.strategy?.watch_plan;
  if (!plan?.length) return "";
  const stretches = plan.map((s) => ({
    title: clean(s.stretch),
    check: sentence(s.watch),
    triggers: (s.triggers || []).map((t) => ({ kind: KIND[t.kind] ? t.kind : "data", label: KIND[t.kind] || KIND.data, when: when(t.condition), then: sentence(t.action) })),
  }));
  return join(heading("How I'll run it after launch"), fence("timeline", { stretches }));
}
