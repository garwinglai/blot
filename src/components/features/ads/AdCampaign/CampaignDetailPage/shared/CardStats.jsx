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
 * ⚠️ TWO COLUMNS, NOT TWO STACKED BLOCKS. The numbers and the funnel answer the
 * same question from opposite ends — what it cost, and where the people went —
 * and stacked they made one card roughly a screen tall, so reading the funnel
 * pushed the spend that explains it off the top and comparing two ad sets meant
 * scrolling between them. Side by side the card is one glance, and the eye
 * travels left to right rather than down.
 *
 * It stacks again below ~600px of container, where a half-width funnel leaves
 * the bars too short to read a proportion off. The rule moves with the layout:
 * between the columns when they're side by side, above the funnel when stacked.
 *
 * Shared because the ad set card and the ad card render exactly this. They had
 * the same block copied into both, which is how two surfaces stop looking like
 * one product.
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
