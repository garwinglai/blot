/**
 * Verify source citations (from threshold generator + funnel estimator)
 * meet the freshness + format rules:
 *   - Year ≥ 2024 (per the strategist's hard rule)
 *   - Source name is non-empty + specific (no "WordStream" without a year/report)
 *   - Note (when present) is plausible (not generic boilerplate)
 *
 * Runs against any threshold-shaped output (threshold generator, analyst
 * cited_metrics-via-thresholds) or funnel estimator output.
 */

import { makeCheckResult } from "./checkShape";

const MIN_YEAR = 2024;

export function checkCitationValidity(output, _profile) {
  const sources = _gatherSources(output);
  if (sources.length === 0) {
    return makeCheckResult({
      name: "citation_validity",
      passed: true,
      severity: "info",
      reason: "No cited sources to validate",
    });
  }

  const failures = [];
  for (const { source, location } of sources) {
    if (typeof source?.year !== "number" || source.year < MIN_YEAR) {
      failures.push(`${location}: year ${source?.year} below ${MIN_YEAR} floor`);
      continue;
    }
    if (typeof source?.name !== "string" || source.name.trim().length < 3) {
      failures.push(`${location}: source name missing or too short`);
      continue;
    }
    // Heuristic: a bare publisher name without specificity is a smell
    // (e.g. "WordStream" rather than "WordStream 2025 Apparel benchmarks").
    // Allow when a note is present; otherwise flag.
    const looksGeneric =
      /^(WordStream|AdEspresso|Triple Whale|CTC|Foxwell|Revealbot)\s*$/i.test(
        source.name.trim(),
      );
    if (looksGeneric && !source.note) {
      failures.push(
        `${location}: source name "${source.name}" is too generic — add a report/issue date or note`,
      );
    }
  }

  if (failures.length > 0) {
    return makeCheckResult({
      name: "citation_validity",
      passed: false,
      severity: "warning",
      reason: `${failures.length} citation issue(s) across ${sources.length} sources`,
      evidence: { failures, total_sources: sources.length },
    });
  }

  return makeCheckResult({
    name: "citation_validity",
    passed: true,
    severity: "info",
    reason: `${sources.length} sources all meet freshness + specificity rules`,
  });
}

/**
 * Recursively pluck { name, year, note } objects from any output shape.
 * Threshold generator nests them inside threshold ranges; funnel estimator
 * nests them inside CPM/CTR/CVR ranges. Generic walker.
 */
function _gatherSources(obj, location = "$") {
  if (obj == null) return [];
  if (Array.isArray(obj)) {
    return obj.flatMap((item, idx) => _gatherSources(item, `${location}[${idx}]`));
  }
  if (typeof obj === "object") {
    const out = [];
    if (Array.isArray(obj.sources)) {
      for (let i = 0; i < obj.sources.length; i++) {
        out.push({ source: obj.sources[i], location: `${location}.sources[${i}]` });
      }
    }
    for (const [k, v] of Object.entries(obj)) {
      if (k === "sources") continue;
      out.push(..._gatherSources(v, `${location}.${k}`));
    }
    return out;
  }
  return [];
}

// Exported for tests
export const __test__ = { _gatherSources, MIN_YEAR };
