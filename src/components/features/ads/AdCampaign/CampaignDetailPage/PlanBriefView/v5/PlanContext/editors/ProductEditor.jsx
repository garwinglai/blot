"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";

// Product economics modal — unit price, average order value, gross margin.
// Mirrors writes to every persistence path the regenerate cascade reads
// (top-level + economics + source_inputs_snapshot + product_focus) so all
// downstream surfaces re-derive consistently. Nested keys deep-merge server
// side, so partial product_focus writes preserve name/landing_url.
export default function ProductEditor({ isOpen, onClose, priceCents, aovCents, marginPercent, onSave }) {
  const [draft, setDraft] = useState(() => ({
    price: dollarsString(priceCents),
    aov: dollarsString(aovCents),
    margin: marginPercent == null ? "" : String(marginPercent),
  }));
  useEffect(() => {
    if (!isOpen) return;
    setDraft({ price: dollarsString(priceCents), aov: dollarsString(aovCents), margin: marginPercent == null ? "" : String(marginPercent) });
  }, [isOpen, priceCents, aovCents, marginPercent]);

  const priceN = Number(draft.price);
  const aovN = Number(draft.aov);
  const marginN = Number(draft.margin);

  const isValid =
    Number.isFinite(priceN) && priceN >= 0 &&
    Number.isFinite(aovN) && aovN > 0 &&
    Number.isFinite(marginN) && marginN >= 0 && marginN <= 100;

  const nextPriceCents = Math.round(priceN * 100);
  const nextAovCents = Math.round(aovN * 100);
  const changed =
    nextPriceCents !== priceCents ||
    nextAovCents !== aovCents ||
    marginN !== marginPercent;

  // Gross profit per sale is unit price × margin — break-even keys on the unit
  // price for a cold conversion, not the basket AOV.
  const profit = isValid ? Math.round((priceN * marginN) / 100) : null;

  const handleSave = () => {
    const updates = {};
    if (nextPriceCents !== priceCents) {
      // Unit price is the break-even base — write it everywhere the recompute
      // reads (top-level + product_focus + economics + snapshot). The PATCH route
      // re-derives revenue_per_order_cents from it.
      updates.price_cents = nextPriceCents;
      updates.product_focus = { ...(updates.product_focus || {}), price_cents: nextPriceCents };
      updates.economics = { ...(updates.economics || {}), price_cents: nextPriceCents };
      updates.source_inputs_snapshot = { ...(updates.source_inputs_snapshot || {}), price_cents: nextPriceCents };
    }
    if (nextAovCents !== aovCents) {
      // The TRUE basket AOV — display/context only, never the break-even base.
      updates.aov_cents = nextAovCents;
      updates.economics = { ...(updates.economics || {}), aov_cents: nextAovCents };
      updates.source_inputs_snapshot = { ...(updates.source_inputs_snapshot || {}), aov_cents: nextAovCents };
    }
    if (marginN !== marginPercent) {
      updates.margin_percent = marginN;
      updates.economics = { ...(updates.economics || {}), margin_percent: marginN };
      updates.source_inputs_snapshot = { ...(updates.source_inputs_snapshot || {}), margin_percent: marginN };
      updates.product_focus = { ...(updates.product_focus || {}), margin_percent: marginN };
    }
    return onSave(updates);
  };

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Product economics"
      description="Unit price and margin drive break-even. Average order value is context only (a cold buyer converts at the unit price)."
      onSave={handleSave}
      canSave={isValid && changed}
    >
      <div className="grid grid-cols-3 gap-3">
        <MoneyField label="Unit price" value={draft.price} onChange={(v) => setDraft({ ...draft, price: v })} />
        <MoneyField label="Average order value" value={draft.aov} onChange={(v) => setDraft({ ...draft, aov: v })} />
        <PercentField label="Margin" value={draft.margin} onChange={(v) => setDraft({ ...draft, margin: v })} />
      </div>
      {profit != null && (
        <p className="text-[12px] text-slate">
          Gross profit per sale: <span className="text-ink font-medium">${profit}</span>
        </p>
      )}
    </PlanFieldModal>
  );
}

function MoneyField({ label, value, onChange }) {
  return (
    <label className="block">
      <span className="block text-[12px] text-slate mb-1.5">{label}</span>
      <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-2.5 py-2">
        <span className="text-[14px] text-slate mr-1">$</span>
        <input type="number" inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums" />
      </div>
    </label>
  );
}

function PercentField({ label, value, onChange }) {
  return (
    <label className="block">
      <span className="block text-[12px] text-slate mb-1.5">{label}</span>
      <div className="flex items-center border border-slate/25 rounded-md bg-paper focus-within:border-plum focus-within:ring-1 focus-within:ring-plum/30 px-2.5 py-2">
        <input type="number" inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value)} className="flex-1 min-w-0 text-[14px] text-ink bg-transparent outline-none tabular-nums" />
        <span className="text-[12px] text-slate ml-1">%</span>
      </div>
    </label>
  );
}

function dollarsString(cents) {
  if (cents == null) return "";
  return String(Math.round(cents / 100));
}

export function formatProduct({ priceCents, aovCents, marginPercent }) {
  // Always render all three so the user can see what's set vs missing and
  // open the modal to fill in the gap. Same "$—" placeholder convention as
  // ExpectedOutcomes.
  const fmtMoney = (cents) => cents != null ? `$${Math.round(cents / 100).toLocaleString()}` : "$—";
  const fmtPct = (pct) => pct != null ? `${pct}%` : "—";
  return `Price ${fmtMoney(priceCents)} · Average order value ${fmtMoney(aovCents)} · Margin ${fmtPct(marginPercent)}`;
}
