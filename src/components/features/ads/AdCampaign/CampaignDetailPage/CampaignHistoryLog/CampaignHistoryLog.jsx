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
    return <SectionShell><p className="px-4 py-3 text-sm text-slate">Loading history...</p></SectionShell>;
  }
  if (error) {
    return <SectionShell><p className="px-4 py-3 text-sm text-apricot">Failed to load history.</p></SectionShell>;
  }

  const entries = data?.entries || [];

  if (entries.length === 0) {
    return (
      <SectionShell>
        <p className="px-4 py-3 text-sm text-slate">
          No history yet. Blot will log decisions, edits, and Meta status changes here.
        </p>
      </SectionShell>
    );
  }

  return (
    <SectionShell>
      <div className="divide-y divide-slate/8">
        {entries.map((entry) => (
          <HistoryRow key={entry.id} entry={entry} />
        ))}
      </div>
    </SectionShell>
  );
}

function SectionShell({ children }) {
  // The editorial Overview owns the section heading externally now —
  // CampaignHistoryLog just renders the timeline body. Kept as a thin
  // wrapper so the existing import shape remains stable.
  return (
    <div className="rounded-xl border border-slate/10 bg-paper">{children}</div>
  );
}

const ACTOR_TONES = {
  Blot: "text-plum",
  You: "text-ink",
  Meta: "text-slate",
};

function HistoryRow({ entry }) {
  const title = entry.title || describeEntry(entry);
  const detail = entry.detail || entry.params?.reason || entry.reason || describeOutcome(entry);
  const when = entry.timestamp ? new Date(entry.timestamp) : null;
  const actor = entry.actor || deriveActor(entry);
  const failed = !!entry.error;
  const actorClass = ACTOR_TONES[actor] || "text-slate";

  return (
    <div className="grid grid-cols-[64px_1fr_auto] gap-4 items-center px-4 py-2.5">
      <span className={`text-[12px] font-medium ${actorClass}`}>{actor}</span>
      <div className="min-w-0">
        <span className="text-[13px] text-ink">{title}</span>
        {detail && (
          <span className={`text-[12px] ml-2 ${failed ? "text-apricot" : "text-slate/60"}`}>
            {detail}
          </span>
        )}
      </div>
      <span className="text-[12px] tabular-nums text-slate/60 whitespace-nowrap text-right">
        {when ? formatDate(when) : "—"}
      </span>
    </div>
  );
}

function deriveActor(entry) {
  if (entry.kind === "external") return "Meta";
  if (entry.kind === "plan_audit") return "Blot";
  return entry.params?.is_proactive ? "Blot" : "You";
}

function formatDate(date) {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function describeEntry(entry) {
  if (entry.kind === "plan_audit") {
    if (entry.action === "duplicated_from") return "Duplicated from another campaign";
    if (entry.action === "checkpoint_evaluated") return `Checkpoint evaluated — ${entry.assessment || ""}`;
    if (entry.action === "version_bump") return `Plan version bump (${entry.trigger || "change"})`;
    if (entry.action === "plan_analyzed") {
      return entry.lifecycle_stage
        ? `Analyzed campaign — ${entry.lifecycle_stage}`
        : "Analyzed campaign";
    }
    if (entry.action === "restraint") {
      return entry.reason || `Holding — ${entry.gate || "gate"}`;
    }
    if (entry.action === "plan_updated") return "Plan updated";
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

