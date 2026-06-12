"use client";

import { useEffect, useRef } from "react";
import StatusDot from "./StatusDot";

function formatRelativeDate(iso) {
  if (!iso) return "—";
  const date = new Date(iso);
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const days = Math.floor((Date.now() - date.getTime()) / (24 * 60 * 60 * 1000));
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  if (days < 7) return `${days} days ago, ${time}`;
  return `${date.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

export default function DraftsTable({ drafts, onSelect, onPush, selectedIds, onToggleSelect, onToggleAll }) {
  const selected = selectedIds || new Set();
  const allSelected = drafts.length > 0 && drafts.every((d) => selected.has(d.id));
  const someSelected = drafts.some((d) => selected.has(d.id)) && !allSelected;

  // Native checkboxes can't express "indeterminate" via props — set it on the node.
  const headerRef = useRef(null);
  useEffect(() => {
    if (headerRef.current) headerRef.current.indeterminate = someSelected;
  }, [someSelected]);

  return (
    <div className="border border-slate/10 rounded-xl overflow-hidden bg-paper">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate/10 text-left text-[11px] uppercase tracking-wide text-slate/70">
            <th className="pl-4 pr-1 py-2 w-8">
              <input
                ref={headerRef}
                type="checkbox"
                checked={allSelected}
                onChange={() => onToggleAll?.()}
                className="accent-plum cursor-pointer align-middle"
                aria-label="Select all plans"
              />
            </th>
            <th className="px-4 py-2 w-36">Status</th>
            <th className="px-4 py-2">Plan</th>
            <th className="px-4 py-2 w-40">Last edited</th>
            <th className="px-4 py-2 w-40 text-right"></th>
          </tr>
        </thead>
        <tbody>
          {drafts.map((d) => {
            const isSelected = selected.has(d.id);
            return (
              <tr
                key={d.id}
                onClick={() => onToggleSelect?.(d.id)}
                className={`border-b border-slate/10 last:border-b-0 cursor-pointer transition-colors ${
                  isSelected ? "bg-plum/5" : "hover:bg-slate/5"
                }`}
              >
                <td className="pl-4 pr-1 py-3" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => onToggleSelect?.(d.id)}
                    className="accent-plum cursor-pointer align-middle"
                    aria-label={`Select ${d.name || "plan"}`}
                  />
                </td>
                <td className="px-4 py-3"><StatusDot status={d.status} /></td>
                <td className="px-4 py-3">
                  <div className="text-ink truncate max-w-md">{d.name || "Untitled plan"}</div>
                </td>
                <td className="px-4 py-3 text-slate text-xs">{formatRelativeDate(d.plan_updated_at || d.updated_at || d.created_at)}</td>
                <td className="px-4 py-3 text-right">
                  {d.status === "creatives_approved" ? (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onPush?.(d.id); }}
                      className="text-xs font-medium text-plum hover:text-plum/80 transition-colors"
                    >
                      Push to Meta →
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onSelect?.(d.id); }}
                      className="text-xs font-medium text-plum hover:text-plum/80 transition-colors"
                    >
                      Continue editing
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
