"use client";

import { useEffect, useState } from "react";
import { XMarkIcon, PlusIcon } from "@heroicons/react/24/outline";
import PlanFieldModal from "../PlanFieldModal";
import { getPlanUrlParams, DEFAULT_URL_PARAMS } from "@/lib/ads/plan/trackingParams";

const rowsEqual = (a, b) =>
  a.length === b.length && a.every((r, i) => r.key === b[i].key && r.value === b[i].value);

/**
 * URL tracking parameters (UTMs). Blot pre-fills the four standard UTMs; the
 * user can edit values, add rows, or remove them. Two tokens resolve at launch:
 * {campaign} → the campaign name, {ad} → each ad's angle. utm_content stays
 * per-ad automatically, so one template covers every ad.
 */
export default function TrackingParamsEditor({ isOpen, planData, onClose, onSave }) {
  const initial = getPlanUrlParams(planData);
  const [rows, setRows] = useState(initial);

  useEffect(() => {
    if (isOpen) setRows(getPlanUrlParams(planData));
      // Seeded on the OPEN transition only. Reacting to the value as well would
    // re-seed mid-edit when the previous save's revalidation lands, throwing
    // the owner's pick away — see hooks/ui/useSeedOnOpen.
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const setRow = (i, patch) => setRows((cur) => cur.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  const addRow = () => setRows((cur) => [...cur, { key: "", value: "" }]);
  const removeRow = (i) => setRows((cur) => cur.filter((_, idx) => idx !== i));
  const resetDefault = () => setRows(DEFAULT_URL_PARAMS.map((r) => ({ ...r })));

  const cleaned = rows.filter((r) => r.key.trim());
  const changed = !rowsEqual(rows, initial);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Tracking parameters"
      description="Added to every ad's link so clicks show up in your analytics. {campaign} fills in the campaign name and {ad} fills in each ad's angle."
      onSave={() => onSave(cleaned)}
      canSave={changed}
    >
      <div className="space-y-2">
        <div className="grid grid-cols-[1fr_1fr_auto] gap-2 text-[11px] font-medium text-slate/70 px-0.5">
          <span>Parameter</span>
          <span>Value</span>
          <span className="w-6" />
        </div>
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center">
            <input
              value={r.key}
              onChange={(e) => setRow(i, { key: e.target.value.replace(/\s/g, "") })}
              placeholder="utm_source"
              className="min-w-0 text-[13px] text-ink bg-paper border border-slate/25 rounded-md px-2.5 py-1.5 outline-none focus:border-plum focus:ring-1 focus:ring-plum/30"
            />
            <input
              value={r.value}
              onChange={(e) => setRow(i, { value: e.target.value })}
              placeholder="meta"
              className="min-w-0 text-[13px] text-ink bg-paper border border-slate/25 rounded-md px-2.5 py-1.5 outline-none focus:border-plum focus:ring-1 focus:ring-plum/30"
            />
            <button
              type="button"
              onClick={() => removeRow(i)}
              className="w-6 h-6 flex items-center justify-center text-slate/50 hover:text-apricot rounded-md hover:bg-apricot/5"
              aria-label="Remove parameter"
            >
              <XMarkIcon className="w-4 h-4" />
            </button>
          </div>
        ))}
        <div className="flex items-center justify-between pt-1">
          <button
            type="button"
            onClick={addRow}
            className="inline-flex items-center gap-1 text-[12px] text-plum hover:text-plum/80"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            Add parameter
          </button>
          <button
            type="button"
            onClick={resetDefault}
            className="text-[12px] text-slate hover:text-ink"
          >
            Reset to default
          </button>
        </div>
      </div>
    </PlanFieldModal>
  );
}

// Row summary — the resolved destination-tag count, e.g. "4 parameters".
export function formatTrackingParams(planData) {
  const rows = getPlanUrlParams(planData).filter((r) => r.key);
  const n = rows.length;
  return n === 1 ? "1 parameter" : `${n} parameters`;
}
