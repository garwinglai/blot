/**
 * The steps of changing a live ad's words on Meta, in order. The server reports each one as
 * it happens (executeEditAd + the execute route); the Setup tab shows them as the checklist
 * the launch uses, so a 10-20 second wait has something to follow instead of a spinner.
 *
 * ⚠️ REAL STEPS, NO TIMER. Each row ticks when the server says that call came back, the same
 * contract as the launch checklist (LaunchProgressModal).
 * ⚠️ UI copy: no em dashes or semicolons.
 */
export const LIVE_AD_EDIT_STEPS = [
  { key: "read", label: "Reading the live ad", detail: "What Meta is showing right now" },
  { key: "build", label: "Building the new version", detail: "Meta makes a new creative with your change" },
  { key: "attach", label: "Pointing the ad at it", detail: "Same ad, same results so far" },
  { key: "confirm", label: "Confirming on Meta", detail: "Checking the ad now shows the new version" },
  { key: "record", label: "Saving to Blot", detail: "So results from today count toward the new version" },
];

/**
 * Fold one reported step into the step map: the named step takes its state and every step
 * before it is done, so a step that reported nothing never leaves a gap. Pure.
 */
export function applyLiveEditStep(stages, { key, state }, steps = LIVE_AD_EDIT_STEPS) {
  const idx = steps.findIndex((s) => s.key === key);
  if (idx === -1) return stages;
  const next = { ...stages };
  for (let i = 0; i < idx; i++) next[steps[i].key] = { state: "done" };
  next[key] = { state };
  return next;
}
