"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";
import { summarizeUsage, fmtPct } from "@/lib/billing/usageSummary";
import { formatDate } from "@/lib/utils/dateFormat";
import UsageBar from "./UsageBar";
import ChallengeTab from "./ChallengeTab";

// Opens up-and-right off the dock button, same as the notifications dropdown.
// ml-4 clears the dock card's right edge — the row it hangs off is inset inside
// that card, so ml-2 would leave the popover a pixel off the border.
const POSITION = "absolute left-full ml-4 bottom-0 w-72 z-50";

export default function UsagePopover({
  status,
  loading,
  onClose,
  tab,
  onTabChange,
  progress,
  progressLoading,
  onShowRequirements,
}) {
  const { openPanel } = useWorkspace();
  const usage = summarizeUsage(status);
  const onChallenge = tab === "challenge";

  const openBilling = () => {
    onClose();
    openPanel("settings", { tab: "billing" });
  };

  return (
    <div className={`${POSITION} bg-paper border border-slate/20 rounded-xl shadow-lg overflow-hidden`}>
      {/*
        ⚠️ THE CHALLENGE TAB IS REMOVED, NOT HIDDEN BEHIND A FLAG. The money-back
        challenge is being retired (user's call, 2026-08-30) and this was the
        second of its two surfaces, the first being ChallengeDock in the platform
        layout. ChallengeTab and every /api/challenge route still exist and still
        work, so restoring it is putting this row back.

        ⚠️ ONE TAB IS STILL A TAB BAR ON PURPOSE. Collapsing it would change the
        popover's height and the whole dock's geometry with it, for a change that
        is meant to be reversible. The row now labels the panel instead of
        offering a choice.
      */}
      <div className="flex border-b border-slate/10">
        {[
          { id: "usage", label: "Usage" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => onTabChange(t.id)}
            className={`flex-1 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide transition-colors ${
              tab === t.id
                ? "text-ink border-b-2 border-plum -mb-px"
                : "text-slate hover:text-slate"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="px-4 py-4 space-y-4">
        {onChallenge ? (
          <ChallengeTab
            progress={progress}
            loading={progressLoading}
            onShowRequirements={onShowRequirements}
          />
        ) : loading ? (
          <p className="text-sm text-slate">Loading...</p>
        ) : !usage ? (
          <p className="text-sm text-slate">Couldn&apos;t load usage.</p>
        ) : usage.isFreePlan ? (
          /* One bar on the free plan. The two-pool split answers "which of my
             credits expire?", which only has an answer once there is a plan:
             the signup grant lands in the never-expiring pool, so the plan bar
             read "Free plan, 0 credits left, 100% used" on an account that had
             spent nothing. Settings already hides its plan row this way. */
          <>
            <UsageBar
              title="Free credits"
              left={`${usage.purchasedLeft.toLocaleString()} credits left`}
              pct={usage.purchasedPct}
              pctLabel={fmtPct(usage.purchasedPct)}
              note="Never expires"
            />
            <p className="text-[11px] text-slate">
              {usage.purchasedLeft > 0
                ? "Subscribe for credits every month."
                : "You've used your free credits. Subscribe to keep creating."}
            </p>
          </>
        ) : (
          <>
            <UsageBar
              title={`${usage.planLabel} plan`}
              left={`${usage.planLeft.toLocaleString()} credits left`}
              pct={usage.usagePct}
              pctLabel={Math.round(usage.usagePct)}
              note={
                status.periodEnd
                  ? `${usage.isCanceling ? "Cancels" : "Resets"} ${formatDate(status.periodEnd)}`
                  : "Doesn't reset"
              }
            />

            {usage.purchasedTotal > 0 ? (
              <UsageBar
                title="Purchased credits"
                left={`${usage.purchasedLeft.toLocaleString()} credits left`}
                pct={usage.purchasedPct}
                pctLabel={fmtPct(usage.purchasedPct)}
                note="Never expires"
              />
            ) : (
              <p className="text-[11px] text-slate">
                No purchased credits. Top up in billing to keep going after your plan runs out.
              </p>
            )}
          </>
        )}
      </div>

      <button
        type="button"
        onClick={openBilling}
        className="w-full px-4 py-2.5 border-t border-slate/10 text-[13px] font-medium text-plum text-left hover:bg-slate/5 transition-colors"
      >
        Billing settings
      </button>
    </div>
  );
}
