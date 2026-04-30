/**
 * Pinned playbook version snapshot for v5 plans.
 *
 * Every v5 plan freezes these strings at approval. The analyzer (Phase F)
 * loads playbooks at the pinned version, never the latest. Strategy A from
 * master doc Section 2: keep all playbook versions indefinitely (no
 * sunsetting in v1).
 *
 * Phase B writes the snapshot. The pinned-load mechanic is Phase F.
 */

// Source: master doc Section 3 plan_data.playbook_versions | confidence: HIGH
export const PINNED_PLAYBOOK_VERSIONS = Object.freeze({
  funnelTaxonomy: "v1",
  diagnosticTree: "v1",
  killScale: "v1",
  fatigue: "v1",
  profitability: "v3",
  // benchmarks_data is the date stamp of the latest curated benchmark refresh
  // pulled from playbooks/industryObjectiveBenchmarks.js + industryBenchmarks.js.
  // Source: master doc Section 3 example value | confidence: HIGH
  benchmarks_data: "2026-04-29",
});

export const PLAYBOOK_VERSION_KEYS = Object.freeze([
  "funnelTaxonomy",
  "diagnosticTree",
  "killScale",
  "fatigue",
  "profitability",
  "benchmarks_data",
]);
