/**
 * Structured logger for the Meta push pipeline.
 *
 * Emits one JSON line per step so a launch attempt can be traced end to end
 * in the server logs — useful while the Meta App is still under review and
 * creative creation fails partway (subcode 1885183). Every line shares a
 * runId so concurrent pushes don't interleave ambiguously, and an `ms` field
 * marks elapsed time from the start of the run.
 */

let counter = 0;

export function createPushLogger({ planId, adAccountId } = {}) {
  const runId = `push_${Date.now().toString(36)}_${(counter++).toString(36)}`;
  const t0 = Date.now();

  function log(step, fields = {}) {
    const line = {
      tag: "meta-push",
      runId,
      step,
      ms: Date.now() - t0,
      ...(planId ? { planId } : {}),
      ...fields,
    };
    // Single-line JSON so log aggregators can parse it, prefixed for grep.
    console.log(`[meta-push] ${step} ${JSON.stringify(line)}`);
  }

  log("run_start", { adAccountId });
  return { runId, log };
}

/** No-op logger so callers/tests that don't pass one still work. */
export const noopPushLog = () => {};
