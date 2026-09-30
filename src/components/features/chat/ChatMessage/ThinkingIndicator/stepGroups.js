/**
 * The checklist's rows, with the ones that run at the same time gathered into one batch.
 *
 * ⚠️ OWNER CALL 2026-09-29: three spinners side by side read as stuck. Rows the server started
 * together carry the same `group`; two or more in a row become one batch the card labels as
 * running in parallel. A group of one is just a row. Each row keeps its index, because its
 * timer is keyed by it (useStepTimings). Pure.
 */
export function groupSteps(steps) {
  const out = [];
  (steps || []).forEach((ps, idx) => {
    const last = out.at(-1);
    if (ps?.group && last?.group === ps.group) last.items.push({ ps, idx });
    else out.push({ group: ps?.group || null, items: [{ ps, idx }] });
  });
  return out.flatMap((seg) => (seg.group && seg.items.length > 1 ? [seg] : seg.items.map((item) => ({ group: null, items: [item] }))));
}

/** "Running 3 in parallel" while any is still going, "Ran 3 in parallel" once they are all done. */
export function parallelLabel(items) {
  const running = items.some(({ ps }) => ps.status !== "done");
  return `${running ? "Running" : "Ran"} ${items.length} in parallel`;
}
