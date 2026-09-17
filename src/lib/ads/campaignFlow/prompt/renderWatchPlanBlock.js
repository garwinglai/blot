/**
 * The watch plan on record, stretch by stretch, as the owner reads it.
 *
 * Blot writes WATCH_PLAN_MARKER where the plan belongs and this fills it, on the stream
 * and in the saved message, so what the owner agrees to is the plan the daily read
 * follows rather than a retelling of it. Pure.
 */
import { clean, fence, lowerFirst, sentence } from "./strategyDoc/docFormat";

export const WATCH_PLAN_MARKER = "{{watch_plan}}";

/** "An ad is rejected" reads as "If an ad is rejected, I'll ...", so the two run as one line. */
const trigger = (t) => {
  const when = lowerFirst(clean(t?.condition).replace(/^if\s+/i, ""));
  // The action already starts with "I'll", which keeps its capital mid-sentence.
  const then = clean(t?.action);
  if (!when) return then ? sentence(then) : null;
  return sentence(then ? `If ${when}, ${then}` : `If ${when}`);
};

export function renderWatchPlanBlock(ctx) {
  const plan = ctx?.strategy?.watch_plan;
  if (!plan?.length) return "";
  const stretches = plan.map((s) => ({
    title: clean(s.stretch),
    lines: [sentence(s.watch), ...(s.triggers || []).map(trigger)].filter(Boolean),
  }));
  return fence("when", { title: "How I'll run it once it's live", stretches });
}
