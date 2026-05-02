"use client";

import { useState } from "react";

// Right-rail readiness checklist. Surfaces what's missing/blocking and the
// strategic warnings worth noticing. UI shell — the SAMPLE_ITEMS list will
// be replaced by a useCampaignReadiness hook in a follow-up.
const SAMPLE_ITEMS = [
  { id: "meta_account", severity: "blocker", label: "Connect Meta ad account", hint: "Required to launch." },
  { id: "pixel", severity: "blocker", label: "Install the Meta pixel", hint: "Sales campaigns need it to track purchases." },
  { id: "landing_page", severity: "blocker", label: "Add a landing page", hint: "Where buyers land after the click." },
  { id: "industry", severity: "blocker", label: "Select your industry", hint: "Drives benchmarks and special-category rules." },
  { id: "creative", severity: "blocker", label: "Add a product image", hint: "At least one image to build the creative." },
  { id: "roas", severity: "warning", label: "Projected ROAS below break-even", hint: "Margin doesn't cover projected CPA." },
  { id: "budget_floor", severity: "warning", label: "Budget below recommended floor", hint: "Sales need ~$20/day to exit learning." },
  { id: "duration", severity: "warning", label: "Duration too short to learn", hint: "Meta needs ~7 days at this budget." },
  { id: "audience_size", severity: "warning", label: "Audience too small", hint: "Targeting may be too narrow." },
  { id: "retargeting", severity: "warning", label: "No retargeting layer", hint: "Warm visitors convert higher." },
];

export default function ActionsNeededCard() {
  const [checked, setChecked] = useState({});
  const blockers = SAMPLE_ITEMS.filter((i) => i.severity === "blocker");
  const warnings = SAMPLE_ITEMS.filter((i) => i.severity === "warning");
  const toggle = (id) => setChecked((c) => ({ ...c, [id]: !c[id] }));

  return (
    <div className="rounded-xl border border-slate/10 bg-paper px-4 py-3.5">
      <h3 className="text-[11px] font-semibold text-slate/60 mb-3 uppercase tracking-wide">Actions needed</h3>
      {blockers.length > 0 && <Group title="Blockers" items={blockers} checked={checked} onToggle={toggle} />}
      {warnings.length > 0 && <Group title="Warnings" items={warnings} checked={checked} onToggle={toggle} className="mt-4" />}
    </div>
  );
}

function Group({ title, items, checked, onToggle, className = "" }) {
  return (
    <div className={className}>
      <p className="text-[10px] font-medium text-slate/55 uppercase tracking-wide mb-2">{title}</p>
      <ul className="space-y-2.5">
        {items.map((item) => (
          <ActionRow key={item.id} item={item} isChecked={!!checked[item.id]} onToggle={() => onToggle(item.id)} />
        ))}
      </ul>
    </div>
  );
}

const SEVERITY_RING = {
  blocker: "border-apricot",
  warning: "border-amber-400",
};

function ActionRow({ item, isChecked, onToggle }) {
  const ring = SEVERITY_RING[item.severity] || "border-slate/30";
  return (
    <li>
      <button type="button" onClick={onToggle} className="w-full text-left flex items-start gap-2 group">
        <span
          className={`mt-0.5 w-3.5 h-3.5 rounded-full border-[1.5px] flex items-center justify-center shrink-0 transition-colors ${
            isChecked ? "border-emerald-500 bg-emerald-500" : ring
          }`}
        >
          {isChecked && (
            <svg className="w-2.5 h-2.5 text-paper" viewBox="0 0 12 12" fill="none">
              <path d="M2.5 6L5 8.5L9.5 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          )}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block text-[12px] font-medium leading-snug ${isChecked ? "text-slate/50 line-through" : "text-ink"}`}>
            {item.label}
          </span>
          <span className={`block text-[11px] leading-snug mt-0.5 ${isChecked ? "text-slate/40" : "text-slate/65"}`}>
            {item.hint}
          </span>
        </span>
      </button>
    </li>
  );
}
