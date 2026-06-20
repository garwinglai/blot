"use client";

import { buildAdjustableRows, buildLockedRows, getDeliveryIssue } from "./metaSettings";

// Campaign-level Meta config — the knobs this campaign has, what they're set to,
// and which you can still change. Read-only: edits happen by asking Blot in chat
// (human-in-the-loop), never inline. Targeting, placements, and the optimization
// event are ad-set settings — they live on the Ad Sets tab, not here.
export default function MetaSettingsCard({ campaign }) {
  const issue = getDeliveryIssue(campaign);
  const adjustable = buildAdjustableRows(campaign);
  const locked = buildLockedRows(campaign);

  return (
    <section>
      <h2 className="text-sm font-semibold text-ink mb-2">Campaign settings</h2>
      <div className="@container rounded-xl border border-slate/10 bg-paper px-5 py-4 space-y-4">
        {issue && (
          <p className="text-[13px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {issue}
          </p>
        )}

        <RowGroup rows={adjustable} />

        {locked.length > 0 && (
          <div className="pt-3 border-t border-slate/10">
            <p className="text-[10px] uppercase tracking-wide text-slate/50 mb-2">Set at creation</p>
            <RowGroup rows={locked} muted />
          </div>
        )}

        <p className="text-[11px] text-slate/50 pt-1">Ask Blot in chat to change any of these.</p>
      </div>
    </section>
  );
}

function RowGroup({ rows, muted }) {
  return (
    <dl className="grid grid-cols-1 @lg:grid-cols-2 gap-x-8 gap-y-3">
      {rows.map(({ label, value }) => (
        <div key={label} className="flex items-baseline justify-between gap-3">
          <dt className={`text-[12px] shrink-0 ${muted ? "text-slate/50" : "text-slate/70"}`}>{label}</dt>
          <dd className={`text-[13px] text-right tabular-nums ${muted ? "text-slate" : "text-ink"}`}>
            {value || "—"}
          </dd>
        </div>
      ))}
    </dl>
  );
}
