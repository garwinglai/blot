"use client";

import ReportActionCard from "./ReportActionCard";

/**
 * Right column — recommended actions as cards. Each card approves (executes on
 * Meta), denies, or opens a chat with Blot about that recommendation. Reuses the
 * lifecycle_actions PATCH endpoint via ReportActionCard.
 */
export default function ReportActions({ actions = [], campaignId, onRefresh }) {
  return (
    <div className="lg:border-l lg:border-slate/10 lg:pl-8">
      <h3 className="text-[13px] font-semibold text-ink mb-3">Recommended actions</h3>
      {actions.length === 0 ? (
        <p className="text-[13px] text-slate/55 italic">No actions needed right now.</p>
      ) : (
        <div className="space-y-3">
          {actions.map((action) => (
            <ReportActionCard
              key={action.id}
              action={action}
              campaignId={campaignId}
              onStatusChange={onRefresh}
            />
          ))}
        </div>
      )}
    </div>
  );
}
