"use client";

import { readReportMoney } from "@/lib/ads/report/readReportMoney";
import ReportSection from "./ReportSection";
import MoneyTiles from "./MoneyTiles";

/**
 * Where the money went and what came back.
 *
 * ⚠️ TWO SHAPES, FOLLOWING THE OBJECTIVE, the same split the plan page makes. A campaign with no
 * sale to price gets three tiles, spend, count and cost against its goal (MoneyTiles), instead
 * of a flow that would be half blank. A sales campaign keeps the bars below.
 *
 * ⚠️ THE EMPTY BARS ARE THE FEATURE. Without a margin Blot can say the ads paid for themselves
 * and cannot say the business made money. Filling those rows with a guess would be the single
 * most damaging number on the page, so they draw as dashed outlines carrying the ask, at the
 * one moment the owner is looking at the hole.
 */
const money = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ReportMoney({ facts, line = null }) {
  const m = readReportMoney(facts);
  if (!m) return null;

  return (
    <ReportSection title="Spend and results" read={line}>
      {m.shape === "revenue" ? <RevenueBars m={m} /> : <MoneyTiles m={m} />}
    </ReportSection>
  );
}

function RevenueBars({ m }) {
  // The widest real number sets the scale, so the two solid bars are comparable by length.
  const max = Math.max(m.spendCents, m.valueBackCents) || 1;
  const verdict = m.adsPaidForThemselves
    ? `The ads paid for themselves with about ${money(m.aheadCents)} to spare.`
    : `The ads are ${money(Math.abs(m.aheadCents))} short of paying for themselves.`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <Row label="You spent on ads" width={(m.spendCents / max) * 100} value={money(m.spendCents)} tone="bg-slate" />
        <Row label={`That brought ${m.results} ${m.resultNoun}`} width={(m.valueBackCents / max) * 100} value={money(m.valueBackCents)} tone="bg-plum" />
        <Row label="Left after making them" blank="we do not know your margin" value="?" />
        <Row label="Your profit, after ads" blank="" value="?" strong />
      </div>
      <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink">
        {verdict}
        {!m.marginKnown && " Whether the business made money depends on your margin, which is not linked yet. Add it once and both blank bars fill in, here and on every future read."}
      </p>
    </>
  );
}

function Row({ label, width, value, tone, blank, strong = false }) {
  return (
    <div className={`grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 ${strong ? "border-t border-silver/50 pt-2.5" : ""}`}>
      <span className={`truncate text-[12.5px] ${strong ? "font-semibold text-ink" : "text-slate"}`}>{label}</span>
      {blank !== undefined ? (
        <span className="flex h-6 items-center rounded-[3px] border border-dashed border-silver px-2.5 text-[11px] text-slate">{blank}</span>
      ) : (
        <span className="block h-6 overflow-hidden rounded-[3px] bg-silver/25">
          <span className={`block h-full rounded-[3px] ${tone}`} style={{ width: `${width}%` }} />
        </span>
      )}
      <span className={`text-right tabular-nums ${strong ? "text-[16px] font-bold text-ink" : "text-[13px] font-semibold text-ink"}`}>{value}</span>
    </div>
  );
}
