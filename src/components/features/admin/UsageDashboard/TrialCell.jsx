"use client";

/**
 * One account's trial, in words.
 *
 * A subscriber shows "n/a", not "0 days left". Anyone who has ever subscribed is
 * outside the trial system (`neverSubscribed` in trial.js), so comped days do
 * nothing for them.
 */
export default function TrialCell({ trial }) {
  if (!trial?.onTrial && !trial?.expired) {
    return <span className="text-xs text-slate">n/a</span>;
  }

  const { daysLeft, extraDays, expired } = trial;
  const comped = extraDays > 0 ? ` (7 + ${extraDays} comped)` : "";

  return (
    <div>
      <div className={expired ? "text-apricot" : "text-ink"}>
        {expired ? "Over" : `${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`}
      </div>
      {extraDays !== 0 && (
        <div className="text-xs text-slate">
          {extraDays > 0 ? comped.trim() : `7 − ${Math.abs(extraDays)} removed`}
        </div>
      )}
    </div>
  );
}
