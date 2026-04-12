"use client";

import { useState } from "react";
import { ArrowTrendingUpIcon, ScaleIcon, ExclamationTriangleIcon, ChevronDownIcon } from "@heroicons/react/24/outline";

const fmtD = (cents) => `$${(cents / 100).toFixed(2).replace(/\.00$/, "")}`;

const STATES = {
  profitable: {
    Icon: ArrowTrendingUpIcon,
    color: "text-emerald-600",
    borderColor: "border-emerald-200/50",
    bgColor: "bg-emerald-50/50",
    title: "Profiting",
  },
  breakeven: {
    Icon: ScaleIcon,
    color: "text-amber-600",
    borderColor: "border-amber-200/50",
    bgColor: "bg-amber-50/50",
    title: "Breaking even",
  },
  unprofitable: {
    Icon: ExclamationTriangleIcon,
    color: "text-apricot",
    borderColor: "border-apricot/20",
    bgColor: "bg-apricot/5",
    title: "Potential loss",
  },
};

function buildInsight({ status, priceCents, marginPercent, costPerEventCents }) {
  const profitPerSale = Math.round(priceCents * (marginPercent / 100));
  const netPerSale = profitPerSale - costPerEventCents;

  const marginLine = `${marginPercent}% margin on ${fmtD(priceCents)} = ${fmtD(profitPerSale)} profit per sale`;
  const cpaLine = `Industry cost per sale for your product is ${fmtD(costPerEventCents)}`;

  const newAdvCaveat = "Your cost per sale will likely start higher and drop as Meta learns your buyers";

  if (status === "profitable") {
    return {
      netLine: `You'll profit ${fmtD(Math.abs(netPerSale))} per sale`,
      breakdowns: [marginLine, cpaLine],
      levers: [newAdvCaveat],
    };
  }

  if (status === "breakeven") {
    return {
      netLine: "You'll roughly break even on each sale",
      breakdowns: [marginLine, cpaLine],
      levers: [
        newAdvCaveat,
        "Better ad creative is the fastest way to lower your cost per sale",
        "Even a small price increase can shift the math in your favor",
      ],
    };
  }

  return {
    netLine: `You'll lose ${fmtD(Math.abs(netPerSale))} per sale`,
    breakdowns: [marginLine, cpaLine],
    levers: [
      newAdvCaveat,
      "If you're early on and testing your cost per sale, this is normal",
      "Consider raising your prices to improve margins",
      "Better creative and landing pages lower acquisition costs the fastest",
    ],
  };
}

export default function ProfitabilityInsight({
  profitabilityStatus,
  priceCents,
  marginPercent,
  costPerEventCents,
}) {
  const [expanded, setExpanded] = useState(false);
  const [tipsExpanded, setTipsExpanded] = useState(false);

  if (!profitabilityStatus || !priceCents || !marginPercent || !costPerEventCents) return null;

  const state = STATES[profitabilityStatus];
  if (!state) return null;

  const { Icon, color, borderColor, bgColor, title } = state;
  const { netLine, breakdowns, levers } = buildInsight({
    status: profitabilityStatus, priceCents, marginPercent, costPerEventCents,
  });

  return (
    <div className={`rounded-lg border ${borderColor} ${bgColor}`}>
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left"
      >
        <Icon className={`w-4 h-4 shrink-0 ${color}`} />
        <div className="flex-1 min-w-0">
          <p className={`text-[13px] font-medium leading-snug ${color}`}>{title}</p>
          <p className="text-[12px] leading-snug text-ink/50">{netLine}</p>
        </div>
        <ChevronDownIcon
          className={`w-3.5 h-3.5 shrink-0 text-ink/30 transition-transform duration-200 ${expanded ? "rotate-180" : ""}`}
        />
      </button>

      {expanded && (
        <div className="px-3 pb-2.5 pl-[38px] space-y-2">
          <ul className="space-y-0.5">
            {breakdowns.map((line, i) => (
              <li key={i} className="text-[12px] leading-snug text-ink/50 flex items-start gap-1.5">
                <span className="shrink-0 mt-1 w-1 h-1 rounded-full bg-ink/20" />
                {line}
              </li>
            ))}
          </ul>

          {levers && (
            <div>
              <button
                type="button"
                onClick={() => setTipsExpanded((v) => !v)}
                className="flex items-center gap-1 text-[11px] font-medium text-ink/40 hover:text-ink/60 transition-colors"
              >
                <span>Tips</span>
                <ChevronDownIcon
                  className={`w-3 h-3 transition-transform duration-200 ${tipsExpanded ? "rotate-180" : ""}`}
                />
              </button>
              {tipsExpanded && (
                <ul className="space-y-0.5 pt-1">
                  {levers.map((lever, i) => (
                    <li key={i} className="text-[11px] leading-snug text-ink/40 flex items-start gap-1.5">
                      <span className="shrink-0 mt-1 w-1 h-1 rounded-full bg-ink/20" />
                      {lever}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

        </div>
      )}
    </div>
  );
}
