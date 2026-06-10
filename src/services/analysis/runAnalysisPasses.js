/**
 * Orchestrator for the 9-pass diagnostic.
 *
 * Runs passes in order, halts when a pass returns halt_downstream=true,
 * collects every pass result so the Layer 2 LLM analyst can synthesize
 * across them. Pure async function — no DB writes, no notifications.
 *
 * Execution model:
 *   pass0a (critical)   ← halt_downstream halts everything else
 *   pass0b (stabilization gate) ← halt prevents passes 1-8 only when
 *                                  campaign hasn't matured. Critical
 *                                  pass0a findings still report.
 *   pass1 (account health)
 *   pass2 (signal quality)   ← halt_downstream halts 3-8 (no trust in
 *                              downstream funnel/per-ad analysis)
 *   pass3 (structure)
 *   pass4 (funnel waterfall)
 *   pass5 (leak diagnosis)    ← receives pass4 result for leak target
 *   pass6 (per-ad differentiation)
 *   pass7 (audience diagnosis)
 *   pass8 (action recommendation) ← receives all prior results
 *
 * Caller provides:
 *   snapshot       - from runCampaignSnapshot()
 *   plan           - campaign_plans row (for plan_data context)
 *   thresholds     - FLAT threshold map keyed by trigger name. SHAPE:
 *                       {
 *                         fatigue_frequency:     { low, mid, high, ... },
 *                         kill_spend_multiplier: { low, mid, high, ... },
 *                         time_floor_days:       { mid, ... },
 *                         ...
 *                       }
 *                    Pass null when thresholds aren't available — passes
 *                    use sensible defaults.
 *
 *                    NOT the cascade envelope returned by generateThresholds().
 *                    generateThresholds() returns
 *                       { declined, thresholds: { fatigue_frequency: {...}, ... },
 *                         caveats, source, bucket_key, ... }
 *                    The caller must unwrap before passing here, e.g.:
 *                       const envelope = await generateThresholds(...);
 *                       const flat = envelope.declined ? null : envelope.thresholds;
 *                       runAnalysisPasses({ ..., thresholds: flat });
 *                    The Layer-2 analyst (runAnalystLlm) takes the FULL
 *                    envelope so it can surface declined/source metadata
 *                    to the LLM. See [[threshold-cascade]].
 *   brandContext   - optional, passed through to passes that want it
 */

import {
  pass0a,
  pass0b,
  pass1,
  pass2,
  pass3,
  pass4,
  pass5,
  pass6,
  pass7,
  pass8,
} from "./analysisPasses";
import { isEcomAnalyzerObjective } from "./objectiveGuard";

export async function runAnalysisPasses({
  snapshot,
  plan = null,
  thresholds = null,
  brandContext = null,
}) {
  if (!snapshot || snapshot.skipped) {
    return {
      results: [],
      halted: true,
      halt_pass: null,
      skip_reason: snapshot?.skip_reason || "no snapshot",
      summary: { healthy: 0, flagged: 0, halt: 0 },
    };
  }

  // M1 guard: the 9-pass diagnostic assumes a purchase funnel. For a clearly
  // non-ecom objective (LEADS/TRAFFIC/APP/…), it does NOT fire — the caller
  // surfaces objective-agnostic Meta-native metrics instead of a broken ecom
  // dashboard. Ambiguous/null objectives fall through to the analyzer as today.
  if (!isEcomAnalyzerObjective(plan?.plan_data?.objective)) {
    return {
      results: [],
      halted: true,
      halt_pass: null,
      skip_reason: "non_ecom_objective",
      objective_agnostic: true,
      summary: { healthy: 0, flagged: 0, halt: 0 },
    };
  }

  const ctx = { snapshot, plan, thresholds, brandContext };
  const results = [];
  let halted = false;
  let haltedAt = null;

  // ── Pass 0a (always runs)
  const r0a = await _safePass("pass0a", () => pass0a(ctx));
  results.push(r0a);
  if (r0a.halt_downstream) {
    halted = true;
    haltedAt = r0a.pass_name;
  }

  if (!halted) {
    // ── Pass 0b
    const r0b = await _safePass("pass0b", () => pass0b(ctx));
    results.push(r0b);
    if (r0b.halt_downstream) {
      halted = true;
      haltedAt = r0b.pass_name;
    }
  }

  if (!halted) {
    // ── Pass 1
    const r1 = await _safePass("pass1", () => pass1(ctx));
    results.push(r1);

    // ── Pass 2 (can halt downstream on bad signal quality)
    const r2 = await _safePass("pass2", () => pass2(ctx));
    results.push(r2);
    if (r2.halt_downstream) {
      halted = true;
      haltedAt = r2.pass_name;
    }
  }

  if (!halted) {
    // ── Passes 3, 4, 5, 6, 7
    const r3 = await _safePass("pass3", () => pass3(ctx));
    results.push(r3);

    const r4 = await _safePass("pass4", () => pass4(ctx));
    results.push(r4);

    const r5 = await _safePass("pass5", () => pass5({ ...ctx, pass4Result: r4 }));
    results.push(r5);

    const r6 = await _safePass("pass6", () => pass6(ctx));
    results.push(r6);

    const r7 = await _safePass("pass7", () => pass7(ctx));
    results.push(r7);

    // ── Pass 8 reads all prior results to suggest the deterministic
    // action hint.
    const r8 = await _safePass("pass8", () =>
      pass8({ ...ctx, priorResults: results }),
    );
    results.push(r8);
  }

  return {
    results,
    halted,
    halt_pass: haltedAt,
    summary: _summarize(results),
  };
}

/**
 * Wrap each pass invocation so a thrown error doesn't bring the whole
 * orchestrator down. We still report a synthetic "halt" pass result so
 * upstream callers know the bug.
 */
async function _safePass(passId, fn) {
  try {
    return await fn();
  } catch (err) {
    console.warn(`[analyzer:${passId}] threw:`, err.message);
    return {
      pass_name: passId,
      status: "halt",
      findings: [
        {
          severity: "warning",
          detail: `Pass threw: ${err.message}`,
          evidence: null,
          target_id: null,
        },
      ],
      halt_downstream: false, // don't cascade further on a pass exception
      metric_paths: [],
    };
  }
}

function _summarize(results) {
  const summary = { healthy: 0, flagged: 0, halt: 0 };
  for (const r of results) {
    summary[r.status] = (summary[r.status] || 0) + 1;
  }
  return summary;
}

// Exported for tests
export const __test__ = { _safePass, _summarize };
