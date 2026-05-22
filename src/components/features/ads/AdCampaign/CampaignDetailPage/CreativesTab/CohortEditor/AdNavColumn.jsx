"use client";

import { deriveStatus } from "@/lib/ads/cohortDraft/cohortDraftShape";

/**
 * Left column: list of ads, grouped by ad_set_role, with a status dot per
 * ad. Click an ad to make it active in the center + right columns.
 */
export default function AdNavColumn({ creatives, activeIndex, onSelect, counts }) {
  const grouped = groupByRole(creatives);

  return (
    <aside className="border-r border-slate/15 bg-paper/40 overflow-y-auto py-2">
      <div className="px-3 pb-2 border-b border-slate/10">
        <p className="text-[10px] text-slate/70 uppercase tracking-wide font-semibold">Cohort</p>
        <p className="text-[11px] text-ink mt-0.5">
          {counts.complete}/{counts.total} complete
        </p>
      </div>

      {grouped.map(({ role, items }) => (
        <div key={role} className="mt-2">
          <p className="px-3 py-1 text-[10px] text-slate/60 uppercase tracking-wide font-semibold">
            {roleLabel(role)}
          </p>
          <ul>
            {items.map((c) => {
              const isActive = c.ad_index === activeIndex;
              const status = c.status || deriveStatus(c);
              return (
                <li key={c.ad_index}>
                  <button
                    type="button"
                    onClick={() => onSelect(c.ad_index)}
                    className={`w-full text-left px-3 py-2 flex items-center gap-2 hover:bg-slate/5 transition-colors ${
                      isActive ? "bg-plum/10 border-l-2 border-plum" : "border-l-2 border-transparent"
                    }`}
                  >
                    <StatusDot status={status} />
                    <span className="text-[12px] text-ink truncate flex-1">
                      Ad {c.ad_index + 1}
                      {c.angle?.label ? ` · ${c.angle.label}` : ""}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </aside>
  );
}

function StatusDot({ status }) {
  const color = status === "complete" ? "bg-emerald-500" : status === "in_progress" ? "bg-amber-400" : "bg-slate/30";
  return <span className={`inline-block w-2 h-2 rounded-full ${color} shrink-0`} aria-label={status} />;
}

function groupByRole(creatives) {
  const map = new Map();
  for (const c of creatives || []) {
    const role = c.ad_set_role || "cold";
    if (!map.has(role)) map.set(role, []);
    map.get(role).push(c);
  }
  return [...map.entries()].map(([role, items]) => ({ role, items }));
}

function roleLabel(role) {
  if (role === "prospecting" || role === "cold") return "Audience Meta+ — cold";
  if (role === "retention" || role === "retargeting") return "Past customers";
  return role;
}
