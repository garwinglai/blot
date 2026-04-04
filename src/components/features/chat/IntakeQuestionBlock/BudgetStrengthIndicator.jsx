"use client";

import { useState } from "react";
import { ChevronDownIcon, ExclamationTriangleIcon, ShieldCheckIcon, BoltIcon } from "@heroicons/react/24/outline";

const TIERS = {
  stuck: {
    label: "Tight budget",
    color: "text-apricot",
    Icon: ExclamationTriangleIcon,
    tips: [
      "Meta needs about 50 results per week to learn who your best customers are.",
      "At this level, the algorithm has very little data — your ads will run, but costs will be unpredictable.",
      "Consider increasing your budget or choosing a shorter, more focused campaign duration.",
    ],
  },
  slow: {
    label: "Budget-friendly",
    color: "text-slate",
    Icon: ShieldCheckIcon,
    tips: [
      "Your budget gives Meta some data to work with, but not enough for full optimization.",
      "Ads will still find buyers — it just takes longer for costs to stabilize.",
      "This is a solid starting point. You can always scale up once you see results.",
    ],
  },
  exits: {
    label: "Performance budget",
    color: "text-plum",
    Icon: BoltIcon,
    tips: [
      "Meta has enough data to quickly learn who your best customers are.",
      "Your ads will optimize within the first week — costs drop and results improve.",
      "This budget gives you the best shot at consistent, profitable performance.",
    ],
  },
};

/**
 * Colored indicator showing budget strength with expandable education tips.
 */
export default function BudgetStrengthIndicator({ learningStatus }) {
  const [expanded, setExpanded] = useState(false);
  const tier = TIERS[learningStatus] || TIERS.stuck;
  const { Icon } = tier;

  return (
    <div className="rounded-lg border border-slate/15 bg-paper overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-slate/5 transition-colors rounded-lg"
      >
        <Icon className={`w-4 h-4 shrink-0 ${tier.color}`} />
        <span className={`text-[13px] font-medium ${tier.color} flex-1`}>{tier.label}</span>
        <ChevronDownIcon className={`w-3.5 h-3.5 text-slate/40 transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="px-3 pb-2.5 space-y-1.5">
          {tier.tips.map((tip, i) => (
            <p key={i} className="text-[12px] leading-snug text-ink/70 pl-6">
              {tip}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
