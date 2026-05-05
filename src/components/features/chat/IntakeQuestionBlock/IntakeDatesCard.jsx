"use client";

import { useRef, useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import IntakeFooter from "./IntakeFooter";

const todayIso = () => {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
};

const formatDisplay = (iso) => {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

/**
 * Step 3: Campaign start / end dates.
 * Start prefills to today, end defaults to "Ongoing".
 * Click any field opens the native calendar picker.
 */
export default function IntakeDatesCard({ previousData, onSelect, onChatAbout, onPrev, disabled }) {
  const [startDate, setStartDate] = useState(previousData?.startDate || todayIso());
  const [endDate, setEndDate] = useState(previousData?.endDate || "");
  const endHiddenRef = useRef(null);

  const openEndPicker = () => {
    const el = endHiddenRef.current;
    if (!el) return;
    try {
      el.showPicker();
    } catch {
      el.focus();
      el.click();
    }
  };

  const handleContinue = () => {
    onSelect({
      startDate,
      endDate: endDate || null,
      label: endDate
        ? `${formatDisplay(startDate)} → ${formatDisplay(endDate)}`
        : `${formatDisplay(startDate)} → Ongoing`,
    });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        {/* Start date */}
        <div>
          <label className="text-[11px] text-ink/50 mb-1 block">Start date</label>
          <input
            type="date"
            value={startDate}
            min={todayIso()}
            onChange={(e) => setStartDate(e.target.value)}
            disabled={disabled}
            className="w-full px-3 py-2 rounded-lg border border-slate/20 bg-paper text-[13px] text-ink hover:border-slate/40 focus:border-plum/40 outline-none transition-colors cursor-pointer"
          />
        </div>

        {/* End date — "Ongoing" placeholder until a date is picked */}
        <div>
          <label className="text-[11px] text-ink/50 mb-1 block">End date</label>
          {endDate ? (
            <div className="relative">
              <input
                type="date"
                value={endDate}
                min={startDate || todayIso()}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={disabled}
                className="w-full px-3 py-2 pr-7 rounded-lg border border-slate/20 bg-paper text-[13px] text-ink hover:border-slate/40 focus:border-plum/40 outline-none transition-colors cursor-pointer"
              />
              <button
                type="button"
                onClick={() => setEndDate("")}
                aria-label="Reset to ongoing"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-slate/10 transition-colors"
              >
                <XMarkIcon className="w-3.5 h-3.5 text-slate/50" />
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={openEndPicker}
                disabled={disabled}
                className="w-full px-3 py-2 rounded-lg border border-slate/20 bg-paper text-left text-[13px] text-ink/50 hover:border-slate/40 hover:text-ink/70 transition-colors cursor-pointer"
              >
                Ongoing until paused
              </button>
              <input
                ref={endHiddenRef}
                type="date"
                value=""
                min={startDate || todayIso()}
                onChange={(e) => setEndDate(e.target.value)}
                tabIndex={-1}
                aria-hidden="true"
                className="sr-only"
              />
            </>
          )}
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-[11px] font-medium text-ink/70 leading-snug">
          Meta reviews ads before they run.
        </p>
        <ul className="text-[11px] text-ink/55 leading-snug space-y-0.5 list-disc pl-3.5 marker:text-ink/30">
          <li>Reviews typically finish within 24 hours</li>
          <li>Your ads may go live up to a day after your start date</li>
        </ul>
      </div>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleContinue}
        continueLabel="Continue"
        disabled={disabled}
      />
    </div>
  );
}
