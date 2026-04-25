"use client";

import useSWR from "swr";

/**
 * CampaignHistoryLog — Phase 4E trust surface.
 *
 * Timeline of everything Blot + user has done to this campaign:
 *   - Decision log: pause/resume/scale/revert/duplicate actions (from /api/campaign-actions/execute)
 *   - Plan audit: plan edits, version bumps, launches, duplications
 *
 * Data source: GET /api/campaigns/[id]/history (merged + sorted DESC by timestamp).
 * The list answers "what happened and why" at a glance and is the concrete
 * answer to Q5 from the Phase 4E design conversation (plan mirrors live state
 * + history preserves the change trail).
 */

const fetcher = (url) => fetch(url).then((r) => r.json());

const ACTION_VERBS = {
  pause: "Paused",
  resume: "Resumed",
  scale: "Scaled",
  duplicate: "Duplicated",
  revert: "Reverted",
  dismissed: "Dismissed",
};

export default function CampaignHistoryLog({ campaignId }) {
  const { data, error, isLoading } = useSWR(
    campaignId ? `/api/campaigns/${campaignId}/history` : null,
    fetcher,
  );

  if (isLoading) {
    return <SectionShell><p className="text-sm text-slate">Loading history...</p></SectionShell>;
  }
  if (error) {
    return <SectionShell><p className="text-sm text-apricot">Failed to load history.</p></SectionShell>;
  }

  const entries = data?.entries || [];
  if (entries.length === 0) {
    return (
      <SectionShell>
        <p className="text-sm text-slate">No actions yet. When Blot pauses, scales, or edits this campaign, it will show up here.</p>
      </SectionShell>
    );
  }

  return (
    <SectionShell>
      <ol className="relative ml-3 space-y-4">
        <div className="absolute left-0 top-0 bottom-0 w-px bg-slate/15" />
        {entries.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
        ))}
      </ol>
    </SectionShell>
  );
}

function SectionShell({ children }) {
  return (
    <details className="group">
      <summary className="text-lg font-medium text-ink cursor-pointer select-none hover:text-ink/80">
        History <span className="text-sm font-normal text-slate/40 group-open:hidden">▸</span>
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

function HistoryRow({ entry }) {
  const title = describeEntry(entry);
  const reason = entry.params?.reason || entry.reason || null;
  const outcome = describeOutcome(entry);
  const when = entry.timestamp ? new Date(entry.timestamp) : null;

  return (
    <li className="relative pl-5">
      <div className="absolute left-0 top-1.5 w-2 h-2 rounded-full bg-slate/25 -translate-x-[3.5px]" />
      <div>
        <div className="flex items-baseline gap-2 flex-wrap">
          <span className="text-[13px] font-medium text-ink">{title}</span>
          {when && (
            <span className="text-[11px] text-slate/60">{formatWhen(when)}</span>
          )}
        </div>
        {reason && <p className="text-[12px] text-ink/60 mt-0.5">{reason}</p>}
        {outcome && (
          <p className={`text-[11px] mt-0.5 ${entry.error ? "text-apricot" : "text-slate/60"}`}>
            {outcome}
          </p>
        )}
      </div>
    </li>
  );
}

function describeEntry(entry) {
  if (entry.kind === "plan_audit") {
    if (entry.action === "duplicated_from") return "Duplicated from another campaign";
    if (entry.action === "checkpoint_evaluated") return `Checkpoint evaluated — ${entry.assessment || ""}`;
    if (entry.action === "version_bump") return `Plan version bump (${entry.trigger || "change"})`;
    return `Plan event: ${entry.action || "updated"}`;
  }

  const verb = ACTION_VERBS[entry.action_type] || entry.action_type;
  const noun = entry.entity_type || "entity";

  if (entry.action_type === "scale" || entry.action_type === "revert") {
    const to = entry.params?.new_budget_cents;
    const from = entry.params?.current_budget_cents || entry.params?.previous_budget_cents;
    if (to != null) {
      return from != null
        ? `${verb} ${noun} from $${Math.round(from / 100)} to $${Math.round(to / 100)}`
        : `${verb} ${noun} to $${Math.round(to / 100)}`;
    }
    return `${verb} ${noun}`;
  }

  if (entry.action_type === "duplicate") {
    const name = entry.params?.new_name ? ` as "${entry.params.new_name}"` : "";
    return `${verb} campaign${name}`;
  }

  if (entry.action_type === "dismissed") {
    const original = entry.params?.snoozed_action_type;
    const scope = entry.params?.scope;
    return original
      ? `Snoozed "${original}" recommendation (${scope || "entity"})`
      : "Dismissed recommendation";
  }

  return `${verb} ${noun}`;
}

function describeOutcome(entry) {
  if (entry.kind === "plan_audit") return null;
  if (entry.error) return `Failed: ${entry.error}`;
  if (entry.action_type === "dismissed") return null;
  const isProactive = entry.params?.is_proactive;
  return isProactive ? "approved by you (Blot recommended)" : "approved by you";
}

function formatWhen(date) {
  const now = new Date();
  const diffMs = now - date;
  const diffMin = Math.round(diffMs / 60000);
  if (diffMin < 1) return "just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.round(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
