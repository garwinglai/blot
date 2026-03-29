"use client";

import { formatNumber } from "../shared";

const STAGES = [
  { key: "impressions", label: "Impressions" },
  { key: "clicks", label: "Clicks", rateKey: "click_rate", rateLabel: "CTR" },
  { key: "landing_page_views", label: "LPV", rateKey: "lpv_rate", rateLabel: "LPV %" },
  { key: "add_to_carts", label: "ATC", rateKey: "atc_rate", rateLabel: "ATC %" },
  { key: "checkouts", label: "Checkout", rateKey: "checkout_rate", rateLabel: "Chk %" },
  { key: "purchases", label: "Purchase", rateKey: "purchase_rate", rateLabel: "Conv %" },
];

export default function EnrichedFunnel({ health }) {
  const funnel = health?.signals?.funnel;
  if (!funnel?.stages && !funnel?.counts) return null;

  const counts = funnel.counts || funnel.stages || {};
  const rates = funnel.rates || funnel.conversion_rates || {};

  if (!counts.impressions && !counts.clicks) {
    return (
      <section>
        <h2 className="text-lg font-medium text-ink mb-4">Funnel</h2>
        <div className="rounded-xl border border-slate/10 bg-slate/5 p-6 text-center text-sm text-slate">
          No traffic yet — scores appear once ads run
        </div>
      </section>
    );
  }

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Funnel</h2>
      <div className="flex flex-wrap items-center gap-1">
        {STAGES.map(({ key, label, rateKey, rateLabel }, i) => {
          const count = counts[key];
          if (count == null && i > 1) return null; // Hide mid-funnel stages with no data

          return (
            <div key={key} className="flex items-center">
              {i > 0 && (
                <div className="flex flex-col items-center mx-1.5">
                  <span className="text-[10px] text-slate/50">{rates[rateKey] != null ? `${(rates[rateKey] * 100).toFixed(1)}%` : ""}</span>
                  <span className="text-slate/30">→</span>
                </div>
              )}
              <div className="rounded-lg border border-slate/10 bg-white/50 px-3 py-2 text-center min-w-[80px]">
                <p className="text-xs text-slate/60 mb-0.5">{label}</p>
                <p className="text-base font-semibold text-ink tabular-nums">{formatNumber(count)}</p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
