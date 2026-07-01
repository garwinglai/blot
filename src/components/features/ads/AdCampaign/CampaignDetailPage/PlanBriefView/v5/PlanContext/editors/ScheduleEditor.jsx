"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";

// Schedule modal — start date, end date, duration days, ongoing toggle.
// Cross-linked: changing start keeps duration and pushes end out; changing
// end recomputes duration; changing duration pushes end. Ongoing = end_date
// null AND duration_days null (no is_ongoing field persisted — see
// strategist/proposePlanDocument).
export default function ScheduleEditor({ isOpen, onClose, schedule, onSave }) {
  const [draft, setDraft] = useState(() => normalize(schedule));
  useEffect(() => { if (isOpen) setDraft(normalize(schedule)); }, [isOpen, schedule]);

  const setStart = (next) => {
    if (!next) return;
    if (draft.isOngoing) { setDraft({ ...draft, startDate: next }); return; }
    const endDate = draft.durationDays ? addDays(next, draft.durationDays) : draft.endDate;
    setDraft({ ...draft, startDate: next, endDate });
  };
  const setEnd = (next) => {
    if (!next || !draft.startDate) return;
    const days = diffDays(draft.startDate, next);
    if (days <= 0) return;
    setDraft({ ...draft, endDate: next, durationDays: days });
  };
  const setDays = (raw) => {
    const n = Number(raw);
    if (!Number.isInteger(n) || n <= 0) { setDraft({ ...draft, durationDays: raw }); return; }
    const startDate = draft.startDate || todayIso();
    setDraft({ ...draft, durationDays: n, startDate, endDate: addDays(startDate, n) });
  };
  const setOngoing = (checked) => {
    if (checked) {
      setDraft({ ...draft, isOngoing: true, endDate: null, durationDays: null, startDate: draft.startDate || todayIso() });
    } else {
      const startDate = draft.startDate || todayIso();
      const days = 14;
      setDraft({ isOngoing: false, startDate, durationDays: days, endDate: addDays(startDate, days) });
    }
  };

  const original = normalize(schedule);
  const changed = JSON.stringify(draft) !== JSON.stringify(original);
  const isValid = !!draft.startDate && (draft.isOngoing || (Number.isInteger(Number(draft.durationDays)) && Number(draft.durationDays) > 0));

  const handleSave = () => {
    const payload = draft.isOngoing
      ? { schedule: { start_date: draft.startDate, end_date: null, duration_days: null }, budget_period: "daily" }
      : { schedule: { start_date: draft.startDate, end_date: draft.endDate, duration_days: Number(draft.durationDays) } };
    return onSave(payload);
  };

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Schedule"
      description="When the campaign runs. Change any field — the others recompute."
      onSave={handleSave}
      canSave={isValid && changed}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start date">
          <input type="date" value={draft.startDate || ""} onChange={(e) => setStart(e.target.value)} className="w-full text-[14px] text-ink bg-paper border border-slate/25 rounded-md px-2.5 py-2 outline-none focus:border-plum focus:ring-1 focus:ring-plum/30" />
        </Field>
        <Field label="End date">
          <input
            type="date"
            value={draft.endDate || ""}
            min={draft.startDate || undefined}
            onChange={(e) => setEnd(e.target.value)}
            disabled={draft.isOngoing}
            className="w-full text-[14px] text-ink bg-paper border border-slate/25 rounded-md px-2.5 py-2 outline-none focus:border-plum focus:ring-1 focus:ring-plum/30 disabled:bg-slate/5 disabled:text-slate/50"
          />
        </Field>
      </div>
      <Field label="Duration (days)">
        <input
          type="number"
          inputMode="numeric"
          value={draft.durationDays ?? ""}
          onChange={(e) => setDays(e.target.value.replace(/[^0-9]/g, ""))}
          disabled={draft.isOngoing}
          placeholder={draft.isOngoing ? "—" : ""}
          className="w-full text-[14px] text-ink bg-paper border border-slate/25 rounded-md px-2.5 py-2 outline-none focus:border-plum focus:ring-1 focus:ring-plum/30 tabular-nums disabled:bg-slate/5 disabled:text-slate/50"
        />
      </Field>
      <label className="flex items-center gap-2 text-[13px] text-ink cursor-pointer select-none">
        <input type="checkbox" checked={draft.isOngoing} onChange={(e) => setOngoing(e.target.checked)} className="w-4 h-4 accent-plum cursor-pointer" />
        Ongoing — no end date (runs until paused)
      </label>
    </PlanFieldModal>
  );
}

function Field({ label, children }) {
  return (
    <label className="block">
      <span className="block text-[12px] text-slate mb-1.5">{label}</span>
      {children}
    </label>
  );
}

function normalize(schedule) {
  const startDate = schedule?.start_date || null;
  const endDate = schedule?.end_date || null;
  const durationDays = schedule?.duration_days ?? null;
  const isOngoing = endDate == null && durationDays == null;
  return { startDate, endDate, durationDays, isOngoing };
}

function todayIso() { return new Date().toISOString().slice(0, 10); }

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function diffDays(startIso, endIso) {
  const a = new Date(`${startIso}T00:00:00Z`).getTime();
  const b = new Date(`${endIso}T00:00:00Z`).getTime();
  return Math.round((b - a) / (1000 * 60 * 60 * 24));
}

export function formatSchedule(schedule) {
  const n = normalize(schedule);
  if (!n.startDate) {
    // No explicit start date is the COMMON, complete case: campaigns push to
    // Meta paused and begin when the user activates them. A duration alone is a
    // real schedule ("starts on launch, runs N days") — only show "—" when
    // there's no duration either (genuinely unset).
    if (n.durationDays != null) return `Starts when you launch · ${n.durationDays} days`;
    return "—";
  }
  if (n.isOngoing) return `${formatHuman(n.startDate)} · runs until you pause`;
  if (n.endDate) return `${formatHuman(n.startDate)} – ${formatHuman(n.endDate)} · ${n.durationDays} days`;
  return `${formatHuman(n.startDate)} · ${n.durationDays} days`;
}

function formatHuman(iso) {
  if (!iso) return "";
  try {
    return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  } catch { return iso; }
}
