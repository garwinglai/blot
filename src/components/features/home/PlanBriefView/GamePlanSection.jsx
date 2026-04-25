"use client";

import { buildScalePauseRules } from "@/lib/ads/business/buildScalePauseRules";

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
  const priorLearnings = data?.prior_learnings;

  // Phase 4D: scaling_rules + pausing_rules live on game_plan for new plans.
  // Old plans lack them — runtime-fallback from target_cpa_cents + objective.
  const hasStoredRules = gamePlan.scaling_rules != null && gamePlan.pausing_rules != null;
  const fallback = hasStoredRules ? null : buildScalePauseRules({
    targetCpaCents: data?.success_metrics?.target_cpa_cents || null,
    expectedCpaCents: data?.expected_cpa_cents || null,
    objective: data?.objective,
  });
  const scalingRules = hasStoredRules ? gamePlan.scaling_rules : fallback.scaling_rules;
  const pausingRules = hasStoredRules ? gamePlan.pausing_rules : fallback.pausing_rules;
  const revertRule = hasStoredRules ? gamePlan.revert_rule : fallback?.revert_rule;
  const rulesUnavailableReason = hasStoredRules
    ? gamePlan.rules_unavailable_reason
    : fallback.rules_unavailable_reason;

  return (
    <div>
      <h3 className="text-sm font-medium text-ink mb-3">Game plan</h3>

      <p className="text-[14px] text-ink/70 leading-relaxed mb-4">{intro}</p>

      {/* Prior learnings reference */}
      {priorLearnings?.campaign_count > 0 && (
        <PriorLearningsNote learnings={priorLearnings} data={data} />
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

      {/* Scale & Pause Rules (Phase 4D) + Revert watch (Phase 4E) */}
      <ScalePauseRules
        scalingRules={scalingRules}
        pausingRules={pausingRules}
        revertRule={revertRule}
        unavailableReason={rulesUnavailableReason}
      />
    </div>
  );
}

function PriorLearningsNote({ learnings, data }) {
  const { campaign_count, latest_roas, cpa_trend_pct } = learnings;

  // Phase 4C: prefer decisional fields (suggested_angle, audience_priorities)
  // over the aggregated winning_angles display list. Objective-aware labels.
  const costLabel = data?.learning_summary?.cost_label || "CPA";
  const campaignNoun = campaign_count === 1 ? "campaign" : "campaigns";

  const trend = cpa_trend_pct != null
    ? cpa_trend_pct < 0
      ? ` ${costLabel} improved ${Math.abs(Math.round(cpa_trend_pct))}% from the previous campaign.`
      : ` ${costLabel} increased ${Math.round(cpa_trend_pct)}% from the previous campaign.`
    : "";

  const roasNote = latest_roas && data?.objective === "SALES"
    ? ` Last ROAS: ${latest_roas.toFixed(1)}x.`
    : "";

  const suggestedAngle = data?.suggested_angle;
  const suggestedRationale = data?.suggested_angle_rationale;
  const angleLine = suggestedAngle
    ? ` Starting with ${suggestedAngle} angle${suggestedRationale ? ` — ${suggestedRationale.toLowerCase()}` : ""}.`
    : "";

  const topAudience = data?.audience_priorities?.[0];
  const audienceLine = topAudience
    ? ` ${audienceTypeLabel(topAudience.audience_type)} audience wins for this product — weighted as primary ad set.`
    : "";

  return (
    <div className="rounded-lg bg-sky/5 border border-sky/15 px-3 py-2 mb-4">
      <p className="text-[13px] text-ink/70 leading-relaxed">
        Based on {campaign_count} previous {campaignNoun} for this product.{trend}{roasNote}{angleLine}{audienceLine}
      </p>
    </div>
  );
}

function audienceTypeLabel(type) {
  if (type === "cold") return "Broad";
  if (type === "lookalike") return "Lookalike";
  if (type === "retargeting") return "Retargeting";
  return type || "Primary";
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

function ScalePauseRules({ scalingRules, pausingRules, revertRule, unavailableReason }) {
  if (unavailableReason === "awareness_objective") {
    return (
      <div className="mt-5">
        <p className="text-[12px] font-medium text-slate uppercase tracking-wide mb-2">Scale &amp; pause rules</p>
        <p className="text-[13px] text-ink/60 leading-relaxed">
          This campaign optimizes for reach and frequency. Cost-based scale and pause thresholds don&apos;t apply here.
        </p>
      </div>
    );
  }

  const hasAny = (scalingRules?.length || 0) + (pausingRules?.length || 0) > 0;
  if (!hasAny) return null;

  return (
    <div className="mt-5">
      <p className="text-[12px] font-medium text-slate uppercase tracking-wide mb-2">Scale &amp; pause rules</p>
      <div className="space-y-1.5">
        {scalingRules.map((rule) => (
          <RuleLine key={rule.id} rule={rule} />
        ))}
        {pausingRules.map((rule) => (
          <RuleLine key={rule.id} rule={rule} />
        ))}
        {revertRule && <RevertWatchLine rule={revertRule} />}
      </div>
    </div>
  );
}

function RevertWatchLine({ rule }) {
  const costNoun = COST_NOUNS[rule.cost_label] || COST_NOUNS.CPA;
  const sources = (rule.sources_cited || []).join(", ");
  return (
    <div className="pt-1">
      <p className="text-[12px] text-ink/70 leading-relaxed">
        After any scale, Blot watches your {costNoun} for {rule.monitor_hours}h.
        If it rises <strong>{rule.cpa_rise_threshold_pct}%+</strong> from the pre-scale baseline,
        Blot will recommend reverting.
      </p>
      {sources && (
        <p className="text-[11px] text-slate/60 leading-relaxed mt-0.5">
          Practitioner consensus ({sources}). Not Meta-documented.
        </p>
      )}
    </div>
  );
}

function RuleLine({ rule }) {
  const dollars = `$${Math.round(rule.cpa_threshold_cents / 100)}`;
  const costNoun = COST_NOUNS[rule.cost_label] || COST_NOUNS.CPA;
  const afterLearning = rule.after_learning_exit ? " after Blot exits learning phase" : "";

  let sentence;
  if (rule.action === "recommend_scale") {
    sentence = (
      <>
        If your {costNoun} stays below <strong>{dollars}</strong> for {rule.days_required}+ days{afterLearning},
        Blot recommends increasing your budget by {rule.scale_pct}%.
      </>
    );
  } else if (rule.action === "recommend_pause") {
    sentence = (
      <>
        If your {costNoun} exceeds <strong>{dollars}</strong> for {rule.days_required}+ days{afterLearning},
        Blot recommends pausing.
      </>
    );
  } else if (rule.action === "flag_for_review") {
    const baseline = `$${Math.round(rule.baseline_cpa_cents / 100)}`;
    sentence = (
      <>
        If your {costNoun} runs {rule.threshold_pct_above}%+ above your historical {baseline} norm
        (<strong>{dollars}</strong>) for {rule.days_required}+ days, Blot will flag it for review.
      </>
    );
  } else {
    return null;
  }

  return (
    <p className="text-[12px] text-ink/70 leading-relaxed">
      {sentence}
    </p>
  );
}

const COST_NOUNS = {
  CPA: "cost per sale",
  CPL: "cost per lead",
  CPC: "cost per click",
};

function formatType(type) {
  return (type || "").replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
