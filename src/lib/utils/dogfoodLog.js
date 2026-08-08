/**
 * Dogfood tracing — the [perf] timings and the campaign/analyzer/landing-page
 * traces that make a live run diagnosable after the fact.
 *
 * Always on. It was opt-in behind BLOT_DOGFOOD_LOGS, which meant the traces were
 * missing from exactly the runs worth reading: the ones on the deployed app,
 * where nobody had thought to set the env var first. These go to stdout, which
 * is the Vercel function log — the only place a production run leaves a trace.
 */
export function dogfoodLog(...args) {
  console.log(...args);
}
