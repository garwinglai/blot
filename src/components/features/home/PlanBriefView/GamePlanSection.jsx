"use client";

const CHECKPOINT_ICONS = {
  launch_health: "rocket",
  early_signal: "signal",
  learning_review: "chart",
  audience_comparison: "users",
  strategy_decision: "flag",
  mid_flight_review: "eye",
  wrap_up: "check",
};

const USER_TYPE_INTRO = {
  new_advertiser: "This is your first campaign -- here's what to expect. The first 7 days are a learning period. Costs will be higher and results inconsistent. That's normal.",
  has_data: "Based on your past campaigns, here's the plan for this one.",
  experienced: "Here's the checkpoint schedule for this campaign.",
};

export default function GamePlanSection({ data }) {
  const gamePlan = data?.game_plan;
  const learningPhase = data?.learning_phase;
  if (!gamePlan?.checkpoints?.length) return null;

  const userType = gamePlan.user_type || "new_advertiser";
  const intro = USER_TYPE_INTRO[userType] || USER_TYPE_INTRO.new_advertiser;
  const checkpoints = gamePlan.checkpoints;
  const contingencies = gamePlan.contingencies || [];
  const priorLearnings = data?.prior_learnings;

  return (
    <div>
      <h3 className="text-sm font-medium text-ink mb-3">Game plan</h3>

      <p className="text-[14px] text-ink/70 leading-relaxed mb-4">{intro}</p>

      {/* Prior learnings reference */}
      {priorLearnings?.campaign_count > 0 && (
        <PriorLearningsNote learnings={priorLearnings} />
      )}

      {/* Learning phase status */}
      {learningPhase && <LearningPhaseBar learningPhase={learningPhase} />}

      {/* Checkpoint timeline */}
      <div className="relative ml-3 mt-4">
        <div className="absolute left-0 top-0 bottom-0 w-px bg-slate/15" />
        {checkpoints.map((cp, i) => (
          <CheckpointRow key={i} checkpoint={cp} isLast={i === checkpoints.length - 1} />
        ))}
      </div>

      {/* Contingencies */}
      {contingencies.length > 0 && (
        <div className="mt-5">
          <p className="text-[12px] font-medium text-slate uppercase tracking-wide mb-2">Safety net</p>
          <div className="space-y-1.5">
            {contingencies.map((c, i) => (
              <ContingencyRow key={i} contingency={c} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function PriorLearningsNote({ learnings }) {
  const { campaign_count, latest_roas, cpa_trend_pct, winning_angles } = learnings;
  let note = `Based on ${campaign_count} previous campaign${campaign_count > 1 ? "s" : ""} for this product`;
  if (latest_roas) note += ` (last ROAS: ${latest_roas.toFixed(1)}x)`;
  note += ".";

  const trend = cpa_trend_pct != null
    ? cpa_trend_pct < 0
      ? ` CPA improved ${Math.abs(Math.round(cpa_trend_pct))}% from the previous campaign.`
      : ` CPA increased ${Math.round(cpa_trend_pct)}% from the previous campaign.`
    : "";

  const angles = winning_angles?.length > 0
    ? ` Winning angles: ${winning_angles.join(", ")}.`
    : "";

  return (
    <div className="rounded-lg bg-sky/5 border border-sky/15 px-3 py-2 mb-4">
      <p className="text-[13px] text-ink/70 leading-relaxed">{note}{trend}{angles}</p>
    </div>
  );
}

function LearningPhaseBar({ learningPhase }) {
  const { events_needed, projected_events_per_day, days_to_exit, status } = learningPhase;

  const STATUS_STYLES = {
    on_track: { bg: "bg-emerald-500", label: "On track" },
    tight: { bg: "bg-amber-500", label: "Tight" },
    at_risk: { bg: "bg-red-500", label: "At risk" },
    unknown: { bg: "bg-slate/40", label: "Estimated" },
  };

  const s = STATUS_STYLES[status] || STATUS_STYLES.unknown;

  return (
    <div className="rounded-lg bg-slate/5 px-3 py-2.5">
      <div className="flex items-center justify-between mb-1">
        <p className="text-[12px] font-medium text-ink/70">Learning phase</p>
        <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full text-paper ${s.bg}`}>{s.label}</span>
      </div>
      <p className="text-[12px] text-ink/60">
        Meta needs ~{events_needed} events to exit learning.{" "}
        {projected_events_per_day ? `At ~${projected_events_per_day} per day, that's ~${days_to_exit} days.` : ""}
      </p>
    </div>
  );
}

const CONTINGENCY_LABELS = {
  cpa_above_150pct: "CPA spikes 50%+ above target",
  zero_conversions_day5: "Zero conversions by day 5",
  learning_exit: "Meta exits learning phase",
  creative_fatigue: "Ad frequency exceeds 3",
  atc_no_purchase_day10: "Add-to-carts but no purchases by day 10",
};

const CONTINGENCY_ACTIONS = {
  pause_investigate: "Pause and investigate",
  check_pixel_and_landing: "Check pixel setup and landing page",
  assess_scale_opportunity: "Assess scaling opportunity",
  refresh_creatives: "Refresh creatives",
  evaluate_funnel: "Evaluate checkout funnel",
};

function CheckpointRow({ checkpoint, isLast }) {
  return (
    <div className={`relative pl-5 ${isLast ? "pb-0" : "pb-4"}`}>
      <div className="absolute left-0 top-1.5 w-2 h-2 rounded-full bg-slate/25 -translate-x-[3.5px]" />
      <div>
        <div className="flex items-baseline gap-2">
          <span className="text-[12px] font-medium text-ink">Day {checkpoint.day}</span>
          <span className="text-[11px] text-slate">{formatType(checkpoint.type)}</span>
        </div>
        <p className="text-[13px] text-ink/60 mt-0.5">{checkpoint.description}</p>
      </div>
    </div>
  );
}

function ContingencyRow({ contingency }) {
  const trigger = CONTINGENCY_LABELS[contingency.trigger] || contingency.trigger;
  const action = CONTINGENCY_ACTIONS[contingency.action] || contingency.action;

  return (
    <div className="flex items-start gap-2 text-[12px]">
      <span className="text-ink/50 shrink-0">If</span>
      <span className="text-ink/70">{trigger}</span>
      <span className="text-ink/50 shrink-0">then</span>
      <span className="font-medium text-ink/70">{action}</span>
    </div>
  );
}

function formatType(type) {
  return (type || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
