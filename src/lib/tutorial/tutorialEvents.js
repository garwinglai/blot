/**
 * What changed in the tutorial between two saves, as event_logs rows.
 *
 * ⚠️ IT EXISTS SO THE NEXT CHANGE TO ONBOARDING IS DECIDED ON NUMBERS. The old
 * tutorial had no step-level record, so "both accounts stalled at products" was
 * worked out by hand from a JSONB column. Every row carries the minutes since
 * the tutorial started, and a finished task the minutes since it was started.
 *
 * Pure: the route diffs the stored progress against what it is about to write.
 */
const minutes = (from, to) => {
  const a = Date.parse(from || "");
  const b = Date.parse(to || "");
  return Number.isNaN(a) || Number.isNaN(b) ? null : Math.round((b - a) / 6000) / 10;
};

export function tutorialEvents(before, after) {
  if (!after) return [];
  const out = [];
  const since = (at) => minutes(after.started_at, at);
  const added = (field) => Object.entries(after[field] || {}).filter(([k]) => !before?.[field]?.[k]);

  if (after.mode && after.mode !== before?.mode) {
    out.push({ eventType: "tutorial.mode", message: `Chose ${after.mode}`, context: { mode: after.mode, minutes: since(after.mode_at) } });
  }
  for (const [task, at] of added("tasks_started")) {
    out.push({ eventType: "tutorial.task_started", message: `Started ${task}`, context: { task, minutes: since(at) } });
  }
  for (const [task, at] of added("tasks_skipped")) {
    out.push({ eventType: "tutorial.task_skipped", message: `Skipped ${task}`, context: { task, minutes: since(at) } });
  }
  for (const [task, at] of added("tasks_finished_at")) {
    out.push({
      eventType: "tutorial.task_finished",
      message: `Finished ${task}`,
      context: { task, minutes: since(at), task_minutes: minutes(after.tasks_started?.[task], at) },
    });
  }
  if (after.checklist_dismissed_at && !before?.checklist_dismissed_at) {
    out.push({ eventType: "tutorial.checklist_hidden", message: "Hid the checklist", context: { minutes: since(after.checklist_dismissed_at) } });
  }
  if (after.completed_at && !before?.completed_at) {
    out.push({ eventType: "tutorial.completed", message: "Finished the tutorial", context: { minutes: since(after.completed_at) } });
  }
  return out;
}
