"use client";

import {
  ArrowTrendingUpIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
  UserGroupIcon,
  SparklesIcon,
} from "@heroicons/react/24/outline";

// Marquee of approval cards — Blot's core loop: it spots a move, explains the
// reasoning, and asks you to approve or deny. Showcases human-in-the-loop
// strategy (scale winners, refresh fatigued creative, cut losers, expand
// reach). Passive showcase: buttons are styled, not interactive.
const RECS = [
  {
    tone: "up",
    icon: ArrowTrendingUpIcon,
    title: "Scale this winner",
    target: "Best Sellers · Ad 3",
    reason: "3.2× ROAS over 4 days. Raise budget from $50 to $80 to capture demand.",
  },
  {
    tone: "warn",
    icon: ArrowPathIcon,
    title: "Refresh the creative",
    target: "Prospecting · Ad 1",
    reason: "Frequency hit 3.4 and CTR dropped 28%. New angles will reset the fatigue.",
  },
  {
    tone: "warn",
    icon: ExclamationTriangleIcon,
    title: "Pause this ad set",
    target: "Retargeting · Set B",
    reason: "Spent $96 for 2 sales. CPA is $48, above your $40 margin.",
  },
  {
    tone: "info",
    icon: UserGroupIcon,
    title: "Add a lookalike",
    target: "Prospecting",
    reason: "Your 3% lookalike converts at $22. A 5% audience widens reach cheaply.",
  },
  {
    tone: "info",
    icon: SparklesIcon,
    title: "Retarget your visitors",
    target: "New campaign",
    reason: "1,240 people viewed but did not buy. Retargeting recovers around 8% cheaply.",
  },
  {
    tone: "up",
    icon: ArrowTrendingUpIcon,
    title: "Raise daily budget",
    target: "Sales campaign",
    reason: "Ads spend out by 2pm. Lifting to $120 captures lost evening demand.",
  },
];

const ACCENTS = {
  up: { bg: "bg-[#16a34a]/10", text: "text-[#16a34a]" },
  warn: { bg: "bg-apricot/15", text: "text-[#b25a45]" },
  info: { bg: "bg-plum/10", text: "text-plum" },
};

function RecCard({ rec }) {
  const a = ACCENTS[rec.tone];
  const Icon = rec.icon;
  return (
    <div className="mr-4 flex h-44 w-80 shrink-0 flex-col justify-between rounded-xl border border-slate/15 bg-paper p-4 shadow-sm">
      <div>
        <div className="flex items-center gap-2">
          <span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${a.bg}`}>
            <Icon className={`h-3.5 w-3.5 ${a.text}`} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-[13px] font-semibold leading-tight text-ink">{rec.title}</p>
            <p className="truncate text-[11px] text-slate/70">{rec.target}</p>
          </div>
        </div>
        <p className="mt-2.5 text-[12px] leading-snug text-ink/80">{rec.reason}</p>
      </div>
      <div className="flex items-center justify-end gap-2">
        <span className="rounded-lg px-3 py-1.5 text-[12px] text-slate">Deny</span>
        <span className="rounded-lg bg-ink px-3 py-1.5 text-[12px] font-medium text-cream">Approve</span>
      </div>
    </div>
  );
}

export default function RecommendationStrip() {
  const track = [...RECS, ...RECS];
  return (
    <section className="overflow-hidden py-6">
      <p className="mb-5 text-center text-xs font-semibold uppercase tracking-[0.18em] text-slate/70">
        Blot recommends. You approve.
      </p>
      <div
        className="relative"
        style={{
          maskImage: "linear-gradient(to right, transparent, #000 6%, #000 94%, transparent)",
          WebkitMaskImage: "linear-gradient(to right, transparent, #000 6%, #000 94%, transparent)",
        }}
      >
        <div
          className="flex w-max hover:[animation-play-state:paused]"
          style={{ animation: "marquee 60s linear infinite" }}
        >
          {track.map((rec, i) => (
            <RecCard key={i} rec={rec} />
          ))}
        </div>
      </div>
    </section>
  );
}
