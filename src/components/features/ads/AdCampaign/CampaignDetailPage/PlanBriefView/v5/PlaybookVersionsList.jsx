"use client";

// Pinned playbook versions per master Section 2 (Strategy A — keep all
// versions indefinitely). Read-only surface; analyzer loads at the pinned
// version per plan, never the latest.
const KEY_LABEL = {
  funnelTaxonomy: "Funnel taxonomy",
  diagnosticTree: "Diagnostic tree",
  killScale: "Kill / scale",
  fatigue: "Fatigue",
  profitability: "Profitability",
  benchmarks_data: "Benchmarks data",
};

export default function PlaybookVersionsList({ playbookVersions }) {
  if (!playbookVersions || typeof playbookVersions !== "object") return null;
  const keys = Object.keys(playbookVersions);
  if (keys.length === 0) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
      {keys.map((k) => (
        <div key={k} className="flex items-baseline justify-between gap-2">
          <dt className="text-[11px] text-slate/65">{KEY_LABEL[k] || k}</dt>
          <dd className="text-[12px] text-ink/80 tabular-nums">{String(playbookVersions[k])}</dd>
        </div>
      ))}
    </dl>
  );
}
