/**
 * Request-scoped LLM usage meter via AsyncLocalStorage.
 *
 * The router (generateObject/generateText WithFallback) meters an LLM call from an
 * explicit `meter` in its options; when none is passed it falls back to the meter
 * in this store. Setting the store once at a request/tool boundary (runBlot, a
 * strategist entry, a standalone route) therefore captures EVERY downstream router
 * call in that scope — no need to thread `meter` through every deep signature.
 *
 * Deliberately NOT read by streamTextWithFallback: the main chat stream is metered
 * separately by runBlot's debitLLM, so reading the store there would double-charge.
 *
 * Node runtime only (these routes run as Node serverless functions, not edge).
 */

import { AsyncLocalStorage } from "node:async_hooks";

const meterStore = new AsyncLocalStorage();

/**
 * Run `fn` with `meter` ({ userId, supabase, action }) active for the duration of
 * its async execution.
 *
 * TWO kinds of meter open a scope:
 *
 *   BILLING meter  — has `userId`. Downstream calls debit that user's credits.
 *   PUBLIC meter   — has `publicSource` and NO userId. Downstream calls record
 *                    their cost to `public_spend` and charge nobody.
 *
 * ⚠️ A PUBLIC METER IS NOT A BILLING METER WITH A MISSING FIELD, AND THE `userId`
 * CHECK BELOW IS LOAD-BEARING. Everything downstream keys "should I charge?" off
 * `meter.userId`, so a public scope can never accidentally debit: there is nobody
 * to debit. It only unlocks the COST recording that used to be skipped entirely.
 *
 * Anything else (background jobs, a meter that is just undefined) is still a
 * no-op passthrough and runs with no scope at all.
 */
export function runWithUsageMeter(meter, fn) {
  if (!meter?.userId && !meter?.publicSource) return fn();
  return meterStore.run(meter, fn);
}

/** The meter for the current async scope, or undefined outside any scope. */
export function getUsageMeter() {
  return meterStore.getStore();
}
