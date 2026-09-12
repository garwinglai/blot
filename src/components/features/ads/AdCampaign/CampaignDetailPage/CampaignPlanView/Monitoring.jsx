"use client";

/**
 * What Blot watches once this is live, and what it does when a tripwire fires.
 *
 * ⚠️ THIS IS NOT ASPIRATIONAL. `deriveWatchConditions` is the single source of truth
 * for a plan's decision points, and `/api/cron/monitor-campaign-plans` evaluates them
 * against synced metrics every morning. The conditions rendered here are the exact
 * ones the monitor fires on, so the page cannot promise a watch that does not run.
 *
 * The monitor decides nothing. It reads already-synced data, notices, and tells you.
 */
export default function Monitoring({ conditions }) {
  const rows = (conditions || []).filter((c) => c?.watch && c?.decision);
  if (!rows.length) return null;

  // The section's own claim carries the "every morning, changes nothing" framing, so
  // this is just the list. `decision` is always a bare verb phrase completing
  // "Blot will ___" — see the contract note on deadlineDecision in watchConditions.
  return (
    <ul className="max-w-[46rem] space-y-4">
      {rows.map((c) => (
        <li key={c.key || c.watch} className="grid grid-cols-[auto_1fr] gap-x-3">
          <span className="mt-[0.62em] h-px w-[7px] shrink-0 bg-silver/70" />
          <p className="text-[13.5px] leading-relaxed text-ink">
            {c.watch}.
            <span className="text-slate"> Blot will {c.decision}.</span>
          </p>
        </li>
      ))}
    </ul>
  );
}
