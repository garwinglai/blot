/**
 * Which phase a running piece of research is in, from the events it has emitted.
 *
 * ⚠️ PURE AND SEPARATE FROM THE COMPONENT BECAUSE IT CANNOT BE TESTED THERE.
 * This repo runs vitest in a node environment with no React testing library, on
 * purpose — so logic left inside a component is logic nothing can check. The
 * first version of this lived in the JSX and a live run could not confirm it
 * worked: every label is in the DOM at all times and only CSS says which is
 * active, so the browser test saw an identical page whether the step advanced or
 * not. Pulling the derivation out is what makes it provable.
 *
 * ⚠️ THE LAST STEP SEEN WINS, NOT THE MOST RECENT EVENT. Events can arrive out
 * of order relative to this list — the engine emits `done` before the route
 * emits `saving` — and a naive "latest event" read would bounce the checklist
 * backwards. Ordering by the pipeline instead makes a late straggler harmless.
 */

/** The phases, in the order they genuinely happen. */
export const RESEARCH_STEPS = [
  "started", "searching", "picking", "libraries", "reading", "angles", "saving",
];

/**
 * @param {Array<{step: string}>} progress — events, in any order
 * @returns {{ step: string, index: number }} the furthest phase reached
 */
export function currentResearchStep(progress = []) {
  const seen = new Set((Array.isArray(progress) ? progress : []).map((e) => e?.step).filter(Boolean));
  // `started` is the floor: a run that has emitted nothing recognisable is still
  // a run that has begun, and showing nothing as active reads as stalled.
  let step = "started";
  for (const s of RESEARCH_STEPS) if (seen.has(s)) step = s;
  return { step, index: RESEARCH_STEPS.indexOf(step) };
}

/**
 * How a phase should render: done, in progress, or not yet.
 *
 * @param {string} step — the phase being drawn
 * @param {number} at — index from currentResearchStep
 */
export function stepState(step, at) {
  const i = RESEARCH_STEPS.indexOf(step);
  if (i < 0) return "pending";
  if (i < at) return "complete";
  if (i === at) return "active";
  return "pending";
}

/**
 * The phases a particular run will actually go through.
 *
 * ⚠️ A NAMED RUN NEVER SEARCHES AND NEVER PICKS, so showing those two with
 * ticks beside them would claim work that did not happen — and one of them,
 * "deciding who actually competes with you", claims a judgement the OWNER made.
 * The engine skips both branches outright when competitors are named; the
 * checklist has to skip them too or it is describing a different run.
 */
export function stepsForRun({ named = false } = {}) {
  return named
    ? RESEARCH_STEPS.filter((s) => s !== "searching" && s !== "picking")
    : RESEARCH_STEPS;
}

/**
 * The visible phases with their state, ready to render.
 *
 * ⚠️ THE CHECKLIST LANDED WITH NOTHING LIT, AND IT READ AS STALLED. "started" is
 * phase zero and is deliberately not shown — it is the moment before any work
 * has been reported — so on the first frame the furthest phase reached was one
 * the list does not draw, and every visible row rendered as pending. A run that
 * takes a minute opened on a screen with no motion in it, which is the one thing
 * a progress list must never do.
 *
 * So "started" resolves to the first phase that IS shown: the run has begun, and
 * the first thing on the list is what it has begun doing. Once a real event
 * arrives the floor stops applying, and each phase completes as the next is
 * reported.
 */
export function stepStates(progress = [], { named = false } = {}) {
  const { index: at } = currentResearchStep(progress);
  const visible = stepsForRun({ named }).filter((s) => s !== "started");
  if (!visible.length) return [];
  const floor = RESEARCH_STEPS.indexOf(visible[0]);
  const effective = Math.max(at, floor);
  return visible.map((step) => ({ step, state: stepState(step, effective) }));
}
