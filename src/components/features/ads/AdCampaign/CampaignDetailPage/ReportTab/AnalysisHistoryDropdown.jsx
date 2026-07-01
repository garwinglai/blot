"use client";

import { useRef, useState } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useClickOutside } from "@/hooks";
import { formatDateTime } from "@/lib/utils/dateFormat";

// The exact date + time of the run, in the viewer's timezone — e.g. "Analysis Jul 1, 2026, 10:42 PM".
function analysisLabel(computedAt) {
  return computedAt ? `Analysis ${formatDateTime(computedAt)}` : "Analysis";
}

/**
 * Picks which past analysis the report's read column shows. Sits left of the Reanalyze button in
 * place of the old "Last analyzed" label. Newest first (the list arrives ordered); selecting one
 * loads that run's read — the moves column stays on the live worklist. Selecting the top entry (or
 * reanalyzing) returns to the latest.
 */
export default function AnalysisHistoryDropdown({ history = [], selectedId = null, onSelect }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useClickOutside(ref, () => setOpen(false), open);
  if (!history.length) return null;

  const latestId = history[0]?.id;
  const activeId = selectedId || latestId;
  const selected = history.find((h) => h.id === activeId) || history[0];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-1.5 rounded-md border border-slate/25 px-2.5 py-1 text-[12px] text-slate transition-colors hover:border-slate/40 hover:text-ink"
      >
        {analysisLabel(selected?.computed_at)}
        <ChevronDownIcon className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1.5 max-h-80 w-[240px] overflow-y-auto rounded-lg border border-slate/12 bg-paper py-1 shadow-lg">
          {history.map((h) => (
            <button
              key={h.id}
              type="button"
              onClick={() => { onSelect?.(h.id); setOpen(false); }}
              className={`block w-full px-3 py-1.5 text-left text-[12px] transition-colors hover:bg-slate/[0.04] ${h.id === activeId ? "font-medium text-ink" : "text-slate"}`}
            >
              {analysisLabel(h.computed_at)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
