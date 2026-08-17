"use client";

import { useState, useEffect } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowTrendingUpIcon,
  ArrowPathIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";

const HOLD_MS = 4000;

// Advertising funnel, last 7 days. `bar` is a visual width (not raw ratio —
// a linear 42/84,000 would vanish); it reads as a funnel narrowing to sales.
const FUNNEL = [
  { label: "Impressions", value: "84,000", bar: 100 },
  { label: "Clicks", value: "1,512", note: "1.8% CTR", bar: 68 },
  { label: "Landing views", value: "1,200", bar: 54 },
  { label: "Add to cart", value: "168", bar: 30 },
  { label: "Purchases", value: "42", note: "$38 / sale", bar: 16 },
];

function FunnelMetrics() {
  return (
    <div className="px-4 pt-3.5 pb-4 border-b border-slate/10">
      <div className="flex items-center justify-between mb-2.5">
        <p className="text-[13px] font-semibold text-ink">Your funnel</p>
        <span className="text-[10px] uppercase tracking-wide text-slate/60">Last 7 days</span>
      </div>
      <div className="space-y-1.5">
        {FUNNEL.map((row) => (
          <div key={row.label} className="flex items-center gap-3">
            <span className="w-24 shrink-0 text-[11px] text-slate">{row.label}</span>
            <div className="flex-1 min-w-0">
              <div className="h-4 rounded bg-slate/10 overflow-hidden">
                <div
                  className="h-full rounded bg-plum/35"
                  style={{ width: `${row.bar}%` }}
                />
              </div>
            </div>
            <div className="w-[88px] shrink-0 text-right">
              <span className="text-[12px] font-semibold text-ink tabular-nums">{row.value}</span>
              {row.note && (
                <span className="block text-[9px] text-slate/60 leading-tight">{row.note}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Recommendation cards Blot surfaces from the funnel — scale, pause, refresh.
// Auto-flips between the three; dots let you pick. Mirrors
// CampaignActionApprovalCard + RecommendationStrip.
const RECS = [
  {
    tone: "up",
    icon: ArrowTrendingUpIcon,
    title: "Scale this winner",
    target: "Best Sellers · Ad 3",
    reason: "3.2× ROAS over 4 days. Raise budget from $50 to $80 to capture demand.",
    cta: "Scale",
  },
  {
    tone: "warn",
    icon: ExclamationTriangleIcon,
    title: "Pause this ad set",
    target: "Retargeting · Set B",
    reason: "Spent $96 for 2 sales. Cost per sale is $48, above your $40 margin.",
    cta: "Pause",
  },
  {
    tone: "info",
    icon: ArrowPathIcon,
    title: "Refresh the creative",
    target: "Prospecting · Ad 1",
    reason: "Frequency hit 3.4 and CTR dropped 28%. New angles reset the fatigue.",
    cta: "Refresh",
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
    <div className="flex h-full flex-col justify-between px-4 py-3.5">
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
      <div className="mt-3 flex items-center justify-end gap-2">
        <span className="rounded-lg px-3 py-1.5 text-[12px] text-slate">Deny</span>
        <span className="rounded-lg bg-plum px-3 py-1.5 text-[12px] font-medium text-cream">
          {rec.cta}
        </span>
      </div>
    </div>
  );
}

// Step 5 visual: funnel metrics on top, an auto-flipping recommendation
// approval card below. Dots pick a card; otherwise it cycles every 4s.
export default function AnalyzeShowcase() {
  const [active, setActive] = useState(0);

  useEffect(() => {
    const t = setTimeout(() => setActive((i) => (i + 1) % RECS.length), HOLD_MS);
    return () => clearTimeout(t);
  }, [active]);

  // Same call as PlanBriefShowcase: an app panel with an action bar gets a
  // surface to sit on, so the Deny/Pause row doesn't float on the page.
  return (
    <div className="w-full max-w-md mx-auto bg-card rounded-2xl shadow-sm shadow-ink/5 overflow-hidden">
      <FunnelMetrics />

      {/* Recommendation card — fixed height so the flip doesn't jump layout */}
      <div className="relative h-[148px] overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.div
            key={active}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: "easeOut" }}
            className="absolute inset-0"
          >
            <RecCard rec={RECS[active]} />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Position dots */}
      <div className="flex justify-center gap-1.5 pb-3">
        {RECS.map((rec, i) => (
          <button
            key={rec.title}
            onClick={() => setActive(i)}
            aria-label={rec.title}
            className={`h-1.5 rounded-full transition-all duration-300 ${
              i === active ? "w-5 bg-plum" : "w-1.5 bg-slate/25 hover:bg-slate/40"
            }`}
          />
        ))}
      </div>
    </div>
  );
}
