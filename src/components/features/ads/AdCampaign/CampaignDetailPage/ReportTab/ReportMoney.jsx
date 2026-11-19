"use client";

import { readReportMoney } from "@/lib/ads/report/readReportMoney";
import ReportSection from "./ReportSection";

/**
 * Where the money went and what came back.
 *
 * ⚠️ THE EMPTY BARS ARE THE FEATURE. Without a margin Blot can say the ads paid for themselves
 * and cannot say the business made money. Filling those rows with a guess would be the single
 * most damaging number on the page, so they draw as dashed outlines carrying the ask, at the
 * one moment the owner is looking at the hole.
 *
 * ⚠️ TWO SHAPES, FOLLOWING THE OBJECTIVE, the same split the plan page makes. A campaign with no
 * sale to price gets spend, count and cost against its goal instead of a flow that would be
 * half blank.
 */
const money = (c) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function ReportMoney({ facts }) {
  const m = readReportMoney(facts);
  if (!m) return null;

  return (
    <ReportSection title="Spend and results">
      <div className="flex flex-col gap-2">
        {m.shape === "revenue" ? <RevenueBars m={m} /> : <CountBars m={m} />}
      </div>
      <Note m={m} />
    </ReportSection>
  );
}

function RevenueBars({ m }) {
  // The widest real number sets the scale, so the two solid bars are comparable by length.
  const max = Math.max(m.spendCents, m.valueBackCents) || 1;
  return (
    <>
      <Row label="You spent on ads" width={(m.spendCents / max) * 100} value={money(m.spendCents)} tone="slate" />
      <Row
        label={`That brought ${m.results} ${m.resultNoun}`}
        width={(m.valueBackCents / max) * 100}
        value={money(m.valueBackCents)}
        tone="plum"
      />
      <Row label="Left after making them" blank="we do not know your margin" value="?" />
      <Row label="Your profit, after ads" blank="" value="?" strong />
    </>
  );
}

function CountBars({ m }) {
  const bar = m.goalCostCents && m.costPerResultCents
    ? Math.min(100, (m.goalCostCents / m.costPerResultCents) * 100)
    : null;
  return (
    <>
      <Row label="You spent on ads" width={100} value={money(m.spendCents)} tone="slate" />
      <Row label={`That brought ${m.results} ${m.resultNoun}`} width={null} value={String(m.results)} />
      {m.costPerResultCents != null && (
        <Row
          label={`Each ${m.resultNoun.replace(/s$/, "")} cost`}
          width={bar == null ? null : 100}
          value={money(m.costPerResultCents)}
          tone="apricot"
          goalPct={bar}
          goalLabel={m.goalCostCents
            ? `aiming for ${money(m.goalCostCents)}${m.expectedCostCents && m.expectedCostCents !== m.goalCostCents ? `, expected ${money(m.expectedCostCents)}` : ""}`
            : null}
        />
      )}
    </>
  );
}

const TONE = { slate: "bg-slate", plum: "bg-plum", apricot: "bg-apricot" };

function Row({ label, width, value, tone = "slate", blank, strong = false, goalPct = null, goalLabel = null }) {
  return (
    <div className={`grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-3 ${strong ? "border-t border-silver/50 pt-2.5" : ""}`}>
      <span className={`truncate text-[12.5px] ${strong ? "font-semibold text-ink" : "text-slate"}`}>{label}</span>
      {blank !== undefined ? (
        <span className="flex h-6 items-center rounded-[3px] border border-dashed border-silver px-2.5 text-[11px] text-slate">
          {blank}
        </span>
      ) : width == null ? (
        <span />
      ) : (
        <span className="relative block h-6 overflow-hidden rounded-[3px] bg-silver/25">
          <span className={`block h-full rounded-[3px] ${TONE[tone]}`} style={{ width: `${width}%` }} />
          {/* The bar to beat, drawn on the bar rather than described beside it. */}
          {goalPct != null && <span className="absolute inset-y-0 w-0.5 bg-plum" style={{ left: `${goalPct}%` }} />}
        </span>
      )}
      <span className={`text-right tabular-nums ${strong ? "text-[16px] font-bold text-ink" : "text-[13px] font-semibold text-ink"}`}>
        {value}
      </span>
      {goalLabel && <span className="col-span-3 -mt-1 text-right text-[11px] text-plum">{goalLabel}</span>}
    </div>
  );
}

/** The one sentence under the bars, and it is the ask when a margin is what is missing. */
function Note({ m }) {
  if (m.shape === "revenue") {
    const verdict = m.adsPaidForThemselves
      ? `The ads paid for themselves with about ${money(m.aheadCents)} to spare.`
      : `The ads are ${money(Math.abs(m.aheadCents))} short of paying for themselves.`;
    if (m.marginKnown) return <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink">{verdict}</p>;
    return (
      <p className="mt-2.5 text-[12.5px] leading-relaxed text-ink">
        {verdict} Whether the business made money depends on your margin, which is not linked yet.
        Add it once and both blank bars fill in, here and on every future read.
      </p>
    );
  }
  if (m.countsDisagree) {
    return (
      <p className="mt-2.5 text-[12.5px] leading-relaxed text-slate">
        The {m.resultNoun} count doesn&apos;t add up yet (see below), so this cost per {m.resultNoun.replace(/s$/, "")} isn&apos;t reliable.
      </p>
    );
  }
  if (m.lowConfidence) {
    return (
      <p className="mt-2.5 text-[12.5px] leading-relaxed text-slate">
        Too few {m.resultNoun} so far to price one reliably. This settles as more come in.
      </p>
    );
  }
  return null;
}
