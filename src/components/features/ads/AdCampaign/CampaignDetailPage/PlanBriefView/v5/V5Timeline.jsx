"use client";

import { usePlanCheckpoints } from "@/hooks/plan";

// Master §14 dynamic timeline — past immutable + future scheduled +
// superseded entries from plan_checkpoints. Replaces Timeline.jsx's
// hardcoded CHECKPOINTS array for v5 plans (master §20: "MonitoringSection
// Timeline UI: Past checkpoints filled circles, user_action events
// distinct icon, future checkpoints hollow circles").
const STATUS_DOT = {
  completed: "bg-plum",
  scheduled: "bg-paper border border-slate/35",
  superseded: "bg-slate/30",
  pending: "bg-paper border border-slate/35",
  cancelled: "bg-slate/20",
};

const TYPE_ICON = {
  user_action_followup: "→",
  contingency_alert: "!",
};

function fmtDate(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function V5Timeline({ metaCampaignId }) {
  const { checkpoints, isLoading } = usePlanCheckpoints(metaCampaignId);

  if (isLoading) {
    return <p className="text-[12px] text-slate/65">Loading timeline…</p>;
  }
  if (!checkpoints.length) {
    return <p className="text-[12px] text-slate/65">Timeline will populate once your campaign launches.</p>;
  }

  // Sort: past first, then today/future. Within each, by checkpoint_date.
  const today = new Date().toISOString().slice(0, 10);
  const past = checkpoints.filter((c) => c.checkpoint_date && c.checkpoint_date.slice(0, 10) <= today);
  const future = checkpoints.filter((c) => !c.checkpoint_date || c.checkpoint_date.slice(0, 10) > today);
  const ordered = [...past, ...future];

  return (
    <ol>
      {ordered.map((cp, i) => (
        <CheckpointRow key={cp.id} cp={cp} isLast={i === ordered.length - 1} />
      ))}
    </ol>
  );
}

function CheckpointRow({ cp, isLast }) {
  const dot = STATUS_DOT[cp.status] || STATUS_DOT.scheduled;
  const icon = TYPE_ICON[cp.checkpoint_type];
  const label = cp.projected_state?.action_type || cp.checkpoint_type || "Checkpoint";
  return (
    <li className="grid grid-cols-[16px_1fr] gap-3">
      <div className="flex flex-col items-center">
        <span className={`w-2.5 h-2.5 rounded-full ${dot} mt-1.5 shrink-0 flex items-center justify-center`}>
          {icon && <span className="text-[8px] text-cream font-bold leading-none">{icon}</span>}
        </span>
        {!isLast && <div className="flex-1 w-px bg-slate/20 my-1" />}
      </div>
      <div className={isLast ? "" : "pb-3.5"}>
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] uppercase tracking-wide text-slate w-16 tabular-nums">
            {fmtDate(cp.checkpoint_date)}
          </span>
          <span className={`text-[12px] font-medium ${cp.status === "superseded" ? "text-ink/45 line-through" : "text-ink"}`}>
            {label.replace(/_/g, " ")}
          </span>
        </div>
        {cp.projected_state?.will_evaluate && (
          <p className="text-[12px] text-ink/55 leading-relaxed mt-0.5 ml-[4.5rem]">
            Evaluating {cp.projected_state.will_evaluate.replace(/_/g, " ")}
          </p>
        )}
        {cp.assessment && (
          <p className="text-[12px] text-ink/55 leading-relaxed mt-0.5 ml-[4.5rem]">{cp.assessment}</p>
        )}
      </div>
    </li>
  );
}
