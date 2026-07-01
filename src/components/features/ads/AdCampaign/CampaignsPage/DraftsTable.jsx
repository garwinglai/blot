"use client";

import { useEffect, useRef } from "react";
import { ChevronUpIcon, ChevronDownIcon } from "@heroicons/react/20/solid";
import { Button } from "@/components/ui/Button";
import StatusDot from "./StatusDot";

// Once a plan is pushed to Meta it's no longer a working draft — the row action
// becomes "View" instead of "Edit".
const LIVE_STATUSES = new Set(["in_meta_drafts", "pushed", "live", "idle", "paused", "archived"]);

// Clickable column header that drives sorting. Shows a direction chevron only
// for the active column so the table reads quietly when sort is untouched.
function SortHeader({ label, sortKey, sort, onSort, className }) {
  const active = sort?.key === sortKey;
  const Chevron = sort?.dir === "asc" ? ChevronUpIcon : ChevronDownIcon;
  return (
    <th className={className}>
      <button
        type="button"
        onClick={() => onSort?.(sortKey)}
        className={`group inline-flex items-center gap-1 uppercase tracking-wide transition-colors hover:text-ink ${
          active ? "text-ink" : ""
        }`}
        aria-label={`Sort by ${label}`}
      >
        {label}
        <Chevron
          className={`w-3 h-3 transition-opacity ${active ? "opacity-100" : "opacity-0 group-hover:opacity-40"}`}
        />
      </button>
    </th>
  );
}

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

export default function DraftsTable({ drafts, onSelect, onPush, selectedIds, onToggleSelect, onToggleAll, sort, onSort }) {
  const selected = selectedIds || new Set();
  const allSelected = drafts.length > 0 && drafts.every((d) => selected.has(d.id));
  const someSelected = drafts.some((d) => selected.has(d.id)) && !allSelected;

  // Native checkboxes can't express "indeterminate" via props — set it on the node.
  const headerRef = useRef(null);
  useEffect(() => {
    if (headerRef.current) headerRef.current.indeterminate = someSelected;
  }, [someSelected]);

  return (
    <div className="@container border border-slate/10 rounded-xl overflow-y-auto overflow-x-auto bg-paper max-h-full">
      <table className="w-full text-sm">
        <thead className="sticky top-0 z-10 bg-paper">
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
            <SortHeader label="Status" sortKey="status" sort={sort} onSort={onSort} className="px-4 py-2 whitespace-nowrap" />
            <SortHeader label="Plan" sortKey="name" sort={sort} onSort={onSort} className="px-4 py-2" />
            <SortHeader label="Last edited" sortKey="plan_updated_at" sort={sort} onSort={onSort} className="hidden @min-[520px]:table-cell px-4 py-2 w-40" />
            <th className="px-4 py-2 text-center whitespace-nowrap"></th>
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
                <td className="px-4 py-3 whitespace-nowrap"><StatusDot status={d.status} /></td>
                <td className="px-4 py-3">
                  <div className="text-ink truncate max-w-md">{d.name || "Untitled plan"}</div>
                </td>
                <td className="hidden @min-[520px]:table-cell px-4 py-3 text-slate text-xs whitespace-nowrap">{formatRelativeDate(d.plan_updated_at || d.updated_at || d.created_at)}</td>
                <td className="px-4 py-3 text-center whitespace-nowrap">
                  {d.status === "creatives_approved" ? (
                    <Button
                      size="sm"
                      variant="primary"
                      onClick={(e) => { e.stopPropagation(); onPush?.(d.id); }}
                    >
                      Push to Meta →
                    </Button>
                  ) : (
                    <Button
                      size="sm"
                      variant={LIVE_STATUSES.has(d.status) ? "outline-apricot" : "outline-plum"}
                      onClick={(e) => { e.stopPropagation(); onSelect?.(d.id); }}
                    >
                      {LIVE_STATUSES.has(d.status) ? "View" : "Edit"}
                    </Button>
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
