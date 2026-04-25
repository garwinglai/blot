"use client";

export default function CohortCallout({ vm, defaultOpen = false }) {
  if (!vm?.retentionEnabled) return null;
  const cohort = vm.cohort;
  const size = cohort.size?.toLocaleString();
  const repeat = cohort.repeatRate != null ? `${Math.round(cohort.repeatRate * 100)}%` : "—";
  const ltv = cohort.avgLtvCents != null ? `$${Math.round(cohort.avgLtvCents / 100)}` : null;
  const retentionAdSet = vm.retention;
  const retentionPct = retentionAdSet?.budget_split_pct;

  return (
    <details open={defaultOpen} className="group rounded-xl border border-plum/20 bg-plum/5 px-4 py-3 [&_summary::-webkit-details-marker]:hidden">
      <summary className="cursor-pointer flex items-start gap-2.5 list-none">
        <div className="w-1.5 h-1.5 rounded-full bg-plum mt-2 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium text-ink">
            Why we added a separate audience for past customers
          </p>
          <p className="text-[12px] text-ink/60 leading-relaxed mt-0.5 group-open:hidden">
            {size} customers · {repeat} buy again · spending {retentionPct}% of budget here
          </p>
        </div>
        <span className="text-plum/60 text-[11px] mt-1.5 group-open:rotate-180 transition-transform">▾</span>
      </summary>
      <div className="mt-2.5 pl-4 text-[12px] text-ink/75 leading-relaxed space-y-1.5">
        <p>
          You have <strong>{size}</strong> past customers and <strong>{repeat}</strong> of them buy again. That&apos;s strong enough that re-targeting them costs less per sale than finding new ones.
        </p>
        {ltv && (
          <p>
            Each repeat customer is worth <strong>{ltv}</strong> on average. Winning them back is high-leverage spend.
          </p>
        )}
        <p>
          We split <strong>{retentionPct}%</strong> of your budget to this group so it doesn&apos;t starve the new-customer audience but still has enough spend to clear Meta&apos;s learning phase.
        </p>
      </div>
    </details>
  );
}
