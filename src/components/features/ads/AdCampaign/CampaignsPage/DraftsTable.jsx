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

// The row's primary action — shared by the wide table and the narrow card so
// the button label/variant logic lives in one place. Approved-creative plans
// push to Meta; everything else opens (View when live, Edit while a draft).
function RowAction({ d, onSelect, onPush }) {
  if (d.status === "creatives_approved") {
    return (
      <Button size="sm" variant="primary" onClick={(e) => { e.stopPropagation(); onPush?.(d.id); }}>
        Push to Meta →
      </Button>
    );
  }
  return (
    <Button
      size="sm"
      variant={LIVE_STATUSES.has(d.status) ? "outline-apricot" : "outline-plum"}
      onClick={(e) => { e.stopPropagation(); onSelect?.(d.id, d.name); }}
    >
      {LIVE_STATUSES.has(d.status) ? "View" : "Edit"}
    </Button>
  );
}

// Narrow-panel layout: each plan becomes a stacked card instead of a table row
// that clips its columns. Name on top, status + last-edited on the line below,
// action on the right — every field the wide table shows stays visible.
function PlanCard({ d, isSelected, onToggleSelect, onSelect, onPush }) {
  return (
    <div
      onClick={() => onToggleSelect?.(d.id)}
      className={`flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
        isSelected ? "bg-plum/5" : "hover:bg-slate/5"
      }`}
    >
      <input
        type="checkbox"
        checked={isSelected}
        onChange={() => onToggleSelect?.(d.id)}
        onClick={(e) => e.stopPropagation()}
        className="mt-1 accent-plum cursor-pointer shrink-0"
        aria-label={`Select ${d.name || "plan"}`}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-3">
          <span className="text-ink text-sm font-medium line-clamp-2 break-words">{d.name || "Untitled plan"}</span>
          <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
            <RowAction d={d} onSelect={onSelect} onPush={onPush} />
          </div>
        </div>
        <div className="mt-1.5 flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate">
          <StatusDot status={d.status} />
          <span className="text-slate/30" aria-hidden>·</span>
          <span>Edited {formatRelativeDate(d.plan_updated_at || d.updated_at || d.created_at)}</span>
        </div>
      </div>
    </div>
  );
}

export default function DraftsTable({ drafts, onSelect, onPush, selectedIds, onToggleSelect, onToggleAll, sort, onSort }) {
  const selected = selectedIds || new Set();
  const allSelected = drafts.length > 0 && drafts.every((d) => selected.has(d.id));
  const someSelected = drafts.some((d) => selected.has(d.id)) && !allSelected;

  // Native checkboxes can't express "indeterminate" via props — set it on the
  // node. Two select-all boxes exist (table header + card-list header) since only
  // one layout renders at a time; keep both in sync.
  const headerRef = useRef(null);
  const cardHeaderRef = useRef(null);
  useEffect(() => {
    if (headerRef.current) headerRef.current.indeterminate = someSelected;
    if (cardHeaderRef.current) cardHeaderRef.current.indeterminate = someSelected;
  }, [someSelected]);

  return (
    <div className="@container border border-slate/10 rounded-xl overflow-y-auto bg-paper max-h-full">
      {/* Narrow panel (<600px): stacked cards so no field gets clipped. Below
          this the fixed columns (status, date, action) leave too little room for
          a readable plan name, so we show the card instead of a cramped table. */}
      <div className="@min-[600px]:hidden">
        <div className="sticky top-0 z-10 flex items-center gap-2 px-4 py-2 border-b border-slate/10 bg-paper">
          <input
            ref={cardHeaderRef}
            type="checkbox"
            checked={allSelected}
            onChange={() => onToggleAll?.()}
            className="accent-plum cursor-pointer"
            aria-label="Select all plans"
          />
          <span className="text-[11px] uppercase tracking-wide text-slate/70">Select all</span>
        </div>
        <div className="divide-y divide-slate/10">
          {drafts.map((d) => (
            <PlanCard
              key={d.id}
              d={d}
              isSelected={selected.has(d.id)}
              onToggleSelect={onToggleSelect}
              onSelect={onSelect}
              onPush={onPush}
            />
          ))}
        </div>
      </div>

      {/* Wide panel (≥600px): full table. w-full + the Plan cell's max-w-0 keep
          it fitting the panel exactly — the Plan name truncates, no column clips. */}
      <table className="hidden @min-[600px]:table w-full text-sm">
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
            <SortHeader label="Last edited" sortKey="plan_updated_at" sort={sort} onSort={onSort} className="px-4 py-2 w-40" />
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
                {/* w-full + max-w-0 makes Plan the greedy, truncating column:
                    w-full claims all leftover width (so Status/date/action stay
                    at their content width instead of bloating), and max-w-0 lets
                    it shrink and truncate when tight so the table never clips. */}
                <td className="px-4 py-3 w-full max-w-0">
                  <div className="text-ink truncate">{d.name || "Untitled plan"}</div>
                </td>
                <td className="px-4 py-3 text-slate text-xs whitespace-nowrap">{formatRelativeDate(d.plan_updated_at || d.updated_at || d.created_at)}</td>
                <td className="px-4 py-3 text-center whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                  <RowAction d={d} onSelect={onSelect} onPush={onPush} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
