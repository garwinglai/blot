"use client";

import { useMoney } from "@/contexts/CurrencyContext";

const BASIS = { break_even: "your break-even", goal: "your goal", campaign_average: "this campaign's average" };

const pct = (p) => (p < 1 ? "under 1%" : `${Math.round(p)}%`);

/** One caution in words. The guard sets the facts (guardCautions.js); the owner reads them here. */
export function cautionLine(c, money) {
  const whole = (cents) => money(cents, { precision: "whole" });
  switch (c.kind) {
    case "not_running": return "This campaign isn't spending right now, so this changes nothing until it runs again.";
    case "little_delivery": return "This campaign has had very little delivery so far.";
    case "profit_unconfirmed": return "Profit isn't confirmed. No margin is set, so more spend could mean more loss.";
    case "learning": return "Meta is still learning this ad set, so its costs may not have settled yet.";
    case "few_views": return `Only ${c.impressions.toLocaleString()} people have seen this ${c.level === "ad" ? "ad" : "ad set"} so far.`;
    case "few_results": {
      const base = `Only ${c.results} result${c.results === 1 ? "" : "s"} so far.`;
      if (c.reference_cents == null) return base;
      return `${base} At ${whole(c.reference_cents)} a result (${BASIS[c.basis] || "the reference"}), ${whole(c.spend_cents)} usually buys about ${c.expected_results}. Getting this few by luck happens ${pct(c.chance_this_few_pct)} of the time.`;
    }
    default: return null;
  }
}

/** What the owner should weigh before approving. Blot recommends; the owner decides. */
export default function MoveCautions({ action }) {
  const { money } = useMoney();
  const lines = (action.signal_data?.cautions || []).map((c) => cautionLine(c, money)).filter(Boolean);
  if (!lines.length) return null;
  return (
    <div className="mt-1 space-y-0.5">
      {lines.map((line) => (
        <p key={line} className="text-[12px] leading-relaxed text-apricot">{line}</p>
      ))}
    </div>
  );
}
