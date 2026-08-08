"use client";

import { PLANS } from "@/lib/billing/creditConfig";
import { formatDate } from "@/lib/utils/dateFormat";

const fmt = (n) => (n || 0).toLocaleString("en-US");

// Whole days between now and when the subscription would have renewed. Floored,
// so it never overstates what the user is giving up.
export function daysLeft(renewsOn) {
  if (!renewsOn) return 0;
  const ms = new Date(renewsOn).getTime() - Date.now();
  return Math.max(0, Math.floor(ms / 86400000));
}

/**
 * What deleting costs a paying user, and the way out. Shown only when there's a
 * live subscription — for everyone else the plain confirmation is the whole
 * story and this would be noise.
 */
export default function DeleteAccountWarning({ status, onGoToBilling }) {
  const days = daysLeft(status.renewsOn);
  const planLabel = PLANS[status.plan]?.label || status.plan;

  return (
    <>
      <div className="rounded-lg border border-apricot/30 bg-apricot/10 p-4">
        <p className="text-sm font-semibold text-ink">
          Deleting ends your {planLabel} subscription right now.
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate">
          {days > 0 ? (
            <>
              You have {days} {days === 1 ? "day" : "days"} left that you already paid
              for, through {formatDate(status.renewsOn)}, and {fmt(status.planBalance)}{" "}
              plan credits. Deleting gives all of it up. You won&apos;t be charged again.
            </>
          ) : (
            <>
              You have {fmt(status.planBalance)} plan credits left. Deleting gives them
              up, and you won&apos;t be charged again.
            </>
          )}
        </p>
      </div>

      <div className="mt-4 rounded-lg border border-ink/10 p-4">
        <p className="text-sm font-semibold text-ink">Want to use what you paid for?</p>
        <p className="mt-1.5 text-sm leading-relaxed text-slate">
          Cancel the subscription instead. You keep your account and your credits until
          it ends, and you&apos;re never charged again.
        </p>
        <button
          type="button"
          onClick={onGoToBilling}
          className="mt-3 text-sm font-medium text-plum underline underline-offset-4 transition-opacity hover:opacity-80"
        >
          Cancel my subscription instead
        </button>
      </div>
    </>
  );
}
