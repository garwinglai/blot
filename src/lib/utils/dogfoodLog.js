/**
 * Opt-in dogfood logging. Off by default — set BLOT_DOGFOOD_LOGS=1 in the env to
 * re-enable the continuity / campaign-action traces used while building the
 * analyzer continuity work. Keeps the noise out of normal runs without deleting
 * the instrumentation (one env var brings it all back).
 */
export function dogfoodLog(...args) {
  if (process.env.BLOT_DOGFOOD_LOGS) console.log(...args);
}
