"use client";

// Phase tones use only brand colors. Apricot signals "warming up" (Learning),
// plum signals brand-primary "winning" momentum (Scaling), slate signals
// neutral "watch" steadiness (Monitoring). All low-saturation washes.
const PHASES = [
  { key: "learning", name: "Learning", description: "Meta searches for buyers. Costs run high.", from: 1, to: 7, tone: "from-apricot/15 to-apricot/5" },
  { key: "scaling", name: "Scaling", description: "Winners emerge. Blot recommends scale.", from: 7, to: 14, tone: "from-plum/12 to-plum/4" },
  { key: "monitoring", name: "Monitoring", description: "Watch for fatigue. Refresh creative.", from: 14, to: 30, tone: "from-slate/10 to-slate/3" },
];

// Day 0 is "now" (the current step the user is on). Future checkpoints fill
// in as the cron loop completes them. The state field drives the dot render
// so the user can see at a glance which checkpoints are done / current /
// upcoming.
const CHECKPOINTS = [
  { day: 0, label: "Approve & launch", description: "Review the plan and creatives, then push live to Meta." },
  { day: 1, label: "Launch health", description: "Verify ads are delivering and Meta accepted them." },
  { day: 3, label: "Early signal", description: "First read on click rate vs. industry benchmark." },
  { day: 7, label: "Learning review", description: "Did Meta exit learning? Compare cost per sale to target." },
  { day: 10, label: "Scale check", description: "If cost per sale stays below target for 3+ days, recommend scale." },
  { day: 14, label: "Mid-flight review", description: "Audit ROAS, fatigue indicators, cohort performance." },
];

// Resolve a checkpoint's state given the preview "progress" mode. Pristine
// is the live default (Day 0 current, rest future). Mid-flight + Complete
// are previews that show how the timeline fills in over a campaign's life.
function resolveState(day, progress) {
  if (progress === "complete") return "done";
  if (progress === "mid-flight") {
    if (day <= 3) return "done";
    if (day === 7) return "current";
    return "future";
  }
  // pristine
  if (day === 0) return "current";
  return "future";
}

// All done / current dots use the brand-primary plum, matching Day 0. The
// phase bands above already tint each phase region; keeping the dots a
// single brand color keeps the timeline calm and avoids competing colors.
const DOT_DONE = "bg-plum";
const DOT_PING = "bg-plum/30";

export default function Timeline({ variant = "labeled", progress = "pristine" }) {
  if (variant === "banded") return <BandedTimeline progress={progress} />;
  return <LabeledTimeline progress={progress} />;
}

function LabeledTimeline({ progress }) {
  return (
    <ol>
      {CHECKPOINTS.map((cp, i) => (
        <CheckpointRow key={cp.day} cp={cp} isLast={i === CHECKPOINTS.length - 1} progress={progress} />
      ))}
    </ol>
  );
}

function BandedTimeline({ progress }) {
  const span = 14;
  const visible = CHECKPOINTS.filter((cp) => cp.day <= span);
  return (
    <div>
      <div className="grid grid-cols-3 gap-1">
        {PHASES.map((phase) => (
          <div key={phase.key} className={`rounded-md bg-gradient-to-b ${phase.tone} px-2 py-1.5 border border-slate/8`}>
            <p className="text-[11px] font-semibold text-ink">{phase.name}</p>
            <p className="text-[10px] text-ink/60 mt-0.5 leading-snug">Days {phase.from}–{phase.to}</p>
          </div>
        ))}
      </div>
      <p className="text-[10px] text-slate/65 mt-1.5 mb-3 leading-relaxed">
        Approximate. Updates with live data once the campaign runs.
      </p>
      <ol>
        {visible.map((cp, i) => (
          <CheckpointRow key={cp.day} cp={cp} isLast={i === visible.length - 1} progress={progress} />
        ))}
      </ol>
    </div>
  );
}

// Row layout: a 16px dot column (centered dot + connecting line below) and
// the content column. Dot and line share the same x-center so the visual
// reads "circle, line, circle, line" cleanly.
function CheckpointRow({ cp, isLast, progress }) {
  const state = resolveState(cp.day, progress);
  return (
    <li className="grid grid-cols-[16px_1fr] gap-3">
      <div className="flex flex-col items-center">
        <Dot state={state} />
        {!isLast && <div className="flex-1 w-px bg-slate/20 my-1" />}
      </div>
      <div className={isLast ? "" : "pb-3.5"}>
        <div className="flex items-baseline gap-2">
          <span className="text-[11px] uppercase tracking-wide text-slate w-12">Day {cp.day}</span>
          <span className="text-[12px] font-medium text-ink">{cp.label}</span>
        </div>
        <p className="text-[12px] text-ink/55 leading-relaxed mt-0.5 ml-14">{cp.description}</p>
      </div>
    </li>
  );
}

function Dot({ state }) {
  // Vertical offset (mt-1.5) aligns dot center with the first line of text
  // in the content column.
  if (state === "done") {
    return <span className={`w-2.5 h-2.5 rounded-full ${DOT_DONE} mt-1.5 shrink-0`} />;
  }
  if (state === "current") {
    return (
      <span className="relative w-2.5 h-2.5 mt-1.5 shrink-0">
        <span className={`absolute inset-0 rounded-full ${DOT_PING} animate-ping`} />
        <span className={`relative block w-2.5 h-2.5 rounded-full ${DOT_DONE}`} />
      </span>
    );
  }
  return <span className="w-2.5 h-2.5 rounded-full bg-paper border border-slate/35 mt-1.5 shrink-0" />;
}
