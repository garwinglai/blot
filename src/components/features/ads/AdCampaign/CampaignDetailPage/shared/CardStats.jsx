"use client";

import { formatNumber, formatCtr } from "./utils";
import { useMoney } from "@/contexts/CurrencyContext";
import FlowBar from "./FlowBar";
import MetricStat from "./MetricStat";
import { objectiveHeadline, objectiveResultLabel } from "./objectiveMetric";

/**
 * CardStats — the body of an ad set card or an ad card: the four headline
 * numbers on the left, the conversion funnel on the right.
 *
 * Side by side, so the spend and the funnel it explains read in one glance.
 * It stacks below ~600px of container, where a half-width funnel is too short to
 * read. The rule sits between the columns side by side, above the funnel stacked.
 */
export default function CardStats({ insights, objective }) {
  const { money, currency } = useMoney();
  const headline = objectiveHeadline(insights, objective, currency);

  return (
    <div className="grid gap-4 @min-[600px]:grid-cols-2 @min-[600px]:gap-6">
      {/* Four across while the card is full width, back to 2×2 once it's sharing
          the card with the funnel: in half the width, four columns give each
          number about sixty pixels and truncate the ones worth reading (a cost
          per result carries cents). */}
      <div className="grid grid-cols-2 @min-[440px]:grid-cols-4 @min-[600px]:grid-cols-2 gap-3 content-start">
        <MetricStat label="Spend" value={money(insights?.spend, { precision: "exact" })} />
        <MetricStat label={headline.label} value={headline.value} />
        <MetricStat label={objectiveResultLabel(objective)} value={formatNumber(insights?.conversions)} />
        <MetricStat label="Link CTR" value={formatCtr(insights)} />
      </div>

      <div className="min-w-0 border-t border-slate/10 pt-3 @min-[600px]:border-t-0 @min-[600px]:pt-0 @min-[600px]:border-l @min-[600px]:border-slate/10 @min-[600px]:pl-6">
        <p className="text-[10px] uppercase tracking-wide text-slate mb-2">Conversion flow</p>
        <FlowBar insights={insights} objective={objective} />
      </div>
    </div>
  );
}
