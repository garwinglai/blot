"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { useState } from "react";

/**
 * One settings block — a campaign, an ad set, or an ad — as a labelled list.
 *
 * Deliberately a definition list rather than a form: most of what Meta holds is not
 * editable from here yet, and a row of disabled inputs reads like something broken rather
 * than something informational. Editable rows opt IN by passing an `action`, so the few
 * that can be changed stand out instead of hiding among thirty greyed-out fields.
 */
export function SetupRow({ label, value, action }) {
  return (
    <div className="flex items-start gap-3 py-1.5">
      <dt className="w-[132px] shrink-0 text-[12px] text-slate">{label}</dt>
      <dd className="min-w-0 flex-1 text-[13px] text-ink break-words">{value}</dd>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export default function SetupSection({ title, subtitle, badge, rows = [], children, defaultOpen = true, dense = false }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={dense ? "rounded-lg border border-slate/12 bg-paper" : "rounded-xl border border-slate/12 bg-paper"}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-2 px-4 py-3 text-left"
      >
        <ChevronDownIcon
          className={`w-4 h-4 shrink-0 text-slate transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">
          <span className={`block truncate font-semibold text-ink ${dense ? "text-[13px]" : "text-[14px]"}`}>{title}</span>
          {subtitle && <span className="block truncate text-[12px] text-slate">{subtitle}</span>}
        </span>
        {badge}
      </button>
      {open && (
        <div className="px-4 pb-3">
          {rows.length > 0 && (
            <dl className="divide-y divide-slate/8">
              {rows.map((r) => <SetupRow key={r.label} {...r} />)}
            </dl>
          )}
          {children}
        </div>
      )}
    </section>
  );
}
