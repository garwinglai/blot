"use client";

import { CubeIcon } from "@heroicons/react/24/outline";

/**
 * Per-sale economics card. Surfaces alongside the budget_schedule intake
 * card whenever a projected CPA is available. The model writes the
 * explanation around it; this card carries the numbers deterministically.
 *
 * Props are dollars (not cents). Currency renders with 2 decimals.
 * Net is colored red on loss, green on profit.
 */
export default function StrategistProfitabilityCard({
  aov,
  marginPct,
  profitPerOrder,
  metaCostPerCustomer,
  netPerSale,
  productName,
  productImage,
  cpaSourceLabel,
}) {
  if (aov == null || metaCostPerCustomer == null || netPerSale == null) return null;
  const isLoss = netPerSale < 0;

  return (
    <div className="my-3 bg-paper border border-slate/15 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-slate/10 flex items-center gap-3">
        {productImage ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={productImage}
            alt=""
            className="w-10 h-10 rounded-md object-cover bg-paper border border-slate/15 shrink-0"
          />
        ) : (
          <div className="w-10 h-10 rounded-md bg-slate/[0.06] border border-slate/15 flex items-center justify-center shrink-0">
            <CubeIcon className="w-4 h-4 text-slate/50" />
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-ink">Per sale</p>
          {productName && (
            <p className="text-[12px] text-slate/65 mt-0.5 truncate">{productName}</p>
          )}
        </div>
      </div>
      <div className="px-4 py-3 space-y-1.5 text-[13px]">
        <Row label="Revenue (AOV)" value={formatMoney(aov)} />
        {marginPct != null && <Row label="Margin" value={`${formatPct(marginPct)}`} />}
        {profitPerOrder != null && <Row label="Profit per order" value={formatMoney(profitPerOrder)} />}
        <Row label="Meta cost per customer" value={formatMoney(metaCostPerCustomer)} muted />
        <Divider />
        <Row
          label="Net profit per sale"
          value={`${isLoss ? "-" : ""}${formatMoney(Math.abs(netPerSale))}`}
          tone={isLoss ? "loss" : "profit"}
          bold
        />
        {cpaSourceLabel && (
          <p className="text-[11px] text-slate/55 pt-1 leading-snug">{cpaSourceLabel}</p>
        )}
      </div>
    </div>
  );
}

function Row({ label, value, muted, tone, bold }) {
  const valueClass = [
    "tabular-nums",
    bold ? "font-semibold" : "",
    tone === "loss" ? "text-red-600" : "",
    tone === "profit" ? "text-emerald-600" : "",
    !tone ? "text-ink" : "",
  ].join(" ");
  return (
    <div className="flex items-baseline justify-between">
      <span className={muted ? "text-slate/70" : "text-ink"}>{label}</span>
      <span className={valueClass}>{value}</span>
    </div>
  );
}

function Divider() {
  return <div className="h-px bg-slate/10 my-1" />;
}

function formatMoney(n) {
  if (n == null) return "";
  const sign = n < 0 ? "-" : "";
  return `${sign}$${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatPct(n) {
  if (n == null) return "";
  // Whole-number margins (20) render as "20%". Decimal margins (22.5) keep 1 decimal.
  return Number.isInteger(n) ? `${n}%` : `${n.toFixed(1)}%`;
}
