/**
 * Signal 2: Benchmark — actual metrics vs industry benchmarks.
 * Above: >= 1.2x benchmark. Below: <= 0.5x benchmark (flagged at 50%).
 */

import { getEffectiveBenchmarks } from "@/playbooks/benchmarks";

export function scoreBenchmark(metrics, industryBenchmarks) {
  const bench = getEffectiveBenchmarks(industryBenchmarks);
  if (!bench) {
    return { signal: "benchmark", status: "insufficient_data", details: {} };
  }

  const ctrRatio = bench.ctr_pct > 0 ? (metrics.ctr || 0) / bench.ctr_pct : null;
  const cpcRatio = bench.cpc_cents > 0 ? bench.cpc_cents / (metrics.cpcCents || 1) : null; // Lower CPC = better
  const roasRatio = bench.avg_roas > 0 ? (metrics.roas || 0) / bench.avg_roas : null;

  const ratios = [ctrRatio, cpcRatio, roasRatio].filter((r) => r != null);
  if (ratios.length === 0) {
    return { signal: "benchmark", status: "insufficient_data", details: {} };
  }

  const avgRatio = ratios.reduce((s, r) => s + r, 0) / ratios.length;
  let status;
  if (avgRatio >= 1.2) status = "above";
  else if (avgRatio <= 0.5) status = "below";
  else status = "at";

  return { signal: "benchmark", status, ctrRatio, cpcRatio, roasRatio, avgRatio };
}
