"use client";

/**
 * Cost build-up card. Visualizes the CPM → CTR → CVR → CPA chain for the
 * projected campaign. Renders after the model's funnel-math explanation.
 *
 * Ranges are dollar strings/percent strings (pre-formatted by runStrategist
 * so the card can stay dumb).
 */
export default function StrategistFunnelCard({
  cpmLow,
  cpmHigh,
  ctrLow,
  ctrHigh,
  cvrLow,
  cvrHigh,
  cpaLow,
  cpaHigh,
  cpaSized,
  contextNote,
}) {
  if (cpmLow == null || cpaHigh == null) return null;

  return (
    <div className="my-3 bg-paper border border-slate/15 rounded-xl overflow-hidden">
      <div className="px-4 pt-3 pb-2.5 border-b border-slate/10">
        <p className="text-[13px] font-semibold text-ink">Estimated costs per metric</p>
        {contextNote && (
          <p className="text-[12px] text-slate/65 mt-0.5">{contextNote}</p>
        )}
      </div>
      <div className="px-4 py-3 space-y-1.5 text-[13px]">
        <Row
          label="Cost per 1,000 views"
          value={formatRange(cpmLow, cpmHigh, formatMoney)}
        />
        <Row
          label="Click rate"
          value={formatRange(ctrLow, ctrHigh, formatPct)}
          muted
        />
        <Row
          label="Buy rate"
          value={formatRange(cvrLow, cvrHigh, formatPct)}
          muted
        />
        <Divider />
        <Row
          label="Cost per customer"
          value={formatRange(cpaLow, cpaHigh, formatMoney)}
          bold
        />
        {cpaSized != null && (
          <p className="text-[11px] text-slate/55 pt-1 leading-snug">
            Sized to {formatMoney(cpaSized)} (high end), so the campaign survives
            if Meta&apos;s cost lands at the expensive end of the range.
          </p>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, muted, bold }) {
  return (
    <div className="flex items-baseline justify-between">
      <span className={muted ? "text-slate/70" : "text-ink"}>{label}</span>
      <span className={["tabular-nums text-ink", bold ? "font-semibold" : ""].join(" ")}>{value}</span>
    </div>
  );
}

function Divider() {
  return <div className="h-px bg-slate/10 my-1" />;
}

function formatRange(low, high, fmt) {
  if (low == null || high == null) return "";
  if (low === high) return fmt(low);
  return `${fmt(low)} – ${fmt(high)}`;
}

function formatMoney(n) {
  if (n == null) return "";
  return `$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPct(n) {
  if (n == null) return "";
  return Number.isInteger(n) ? `${n}%` : `${n.toFixed(1)}%`;
}
