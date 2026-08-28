"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { DAYPART_DAY_LABELS } from "@/lib/ads/plan/adSetEditTransforms";

const HOURS = Array.from({ length: 25 }, (_, h) => h); // 0..24

function hourLabel(h) {
  if (h === 0 || h === 24) return "12am";
  if (h === 12) return "12pm";
  return h < 12 ? `${h}am` : `${h - 12}pm`;
}

/**
 * Ad schedule (dayparting) — run this ad set only on certain days + hours.
 * Requires a LIFETIME budget (Meta constraint), so on a daily-budget plan this
 * explains how to enable it rather than shipping a schedule Meta would reject.
 */
export default function AdSetDaypartingEditor({ isOpen, adSet, isLifetime, onClose, onSave }) {
  const stored = adSet?.dayparting || null;
  const [scheduled, setScheduled] = useState(!!stored);
  const [days, setDays] = useState(stored?.days || [1, 2, 3, 4, 5]);
  const [startHour, setStartHour] = useState(stored?.start_hour ?? 8);
  const [endHour, setEndHour] = useState(stored?.end_hour ?? 23);

  useEffect(() => {
    if (!isOpen) return;
    setScheduled(!!stored);
    setDays(stored?.days || [1, 2, 3, 4, 5]);
    setStartHour(stored?.start_hour ?? 8);
    setEndHour(stored?.end_hour ?? 23);
  }, [isOpen, stored]);

  const toggleDay = (d) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d].sort((a, b) => a - b)));

  const valid = !scheduled || (days.length > 0 && endHour > startHour);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Ad schedule"
      description="Run this ad set only on the days and hours you choose. Times are in the viewer's own time zone."
      onSave={() => onSave(scheduled ? { days, startHour, endHour } : null)}
      canSave={isLifetime && valid}
    >
      {!isLifetime ? (
        <p className="text-[13px] text-slate leading-relaxed">
          Ad scheduling needs a <span className="text-ink font-medium">lifetime budget</span>. Your campaign uses a daily
          budget, so it runs all the time. Switch the campaign to a total (lifetime) budget in Campaign setup to schedule
          specific hours.
        </p>
      ) : (
        <>
          <div className="inline-flex rounded-md border border-slate/25 p-0.5 gap-0.5">
            <Toggle active={!scheduled} onClick={() => setScheduled(false)}>Runs all the time</Toggle>
            <Toggle active={scheduled} onClick={() => setScheduled(true)}>Set a schedule</Toggle>
          </div>

          {scheduled && (
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap gap-1.5">
                {DAYPART_DAY_LABELS.map((label, d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => toggleDay(d)}
                    className={`text-[12px] px-2.5 py-1.5 rounded-md border transition-colors ${
                      days.includes(d)
                        ? "bg-plum text-on-plum border-plum"
                        : "text-slate border-slate/25 hover:border-slate/40"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 text-[13px]">
                <HourSelect value={startHour} onChange={setStartHour} options={HOURS.slice(0, 24)} />
                <span className="text-slate">to</span>
                <HourSelect value={endHour} onChange={setEndHour} options={HOURS.slice(1)} />
              </div>
              {days.length === 0 && <p className="text-[12px] text-apricot">Pick at least one day.</p>}
              {endHour <= startHour && <p className="text-[12px] text-apricot">End time must be after the start time.</p>}
            </div>
          )}
        </>
      )}
    </PlanFieldModal>
  );
}

function HourSelect({ value, onChange, options }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="text-[13px] text-ink bg-paper border border-slate/25 rounded-md px-2 py-1.5 outline-none focus:border-plum"
    >
      {options.map((h) => (
        <option key={h} value={h}>{hourLabel(h)}</option>
      ))}
    </select>
  );
}

function Toggle({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[12px] px-2.5 py-1 rounded transition-colors ${active ? "bg-plum text-on-plum" : "text-slate hover:text-ink"}`}
    >
      {children}
    </button>
  );
}
