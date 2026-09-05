"use client";

/**
 * One account's trial, in words. Four states, because they need four different
 * things from whoever is reading the screen.
 *
 * ⚠️ A SUBSCRIBER IS "n/a", NOT "0 days left". Anyone who has ever subscribed is
 * outside the trial system entirely — `neverSubscribed` in trial.js gates the
 * whole thing — so comping them days does nothing at all. Printing a countdown
 * for them invites exactly that wasted grant.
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
