"use client";

import { useState } from "react";
import FunnelBandRow from "./FunnelBandRow";

function dollars(cents) {
  if (!Number.isFinite(cents)) return null;
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

/**
 * Derive a cost-per-sale range from the impression-count band + funnel-stage
 * midpoint rates. Mirrors the variance band the intake slider surfaces
 * (CPM is the single largest cost-variance source; mid-funnel rates use
 * point estimates because their benchmarks publish point estimates, not
 * ranges). Returns null when inputs are insufficient.
 *
 * Math:
 *   best_purchases  = impression.high_count × ctr_mid × lpv_mid × atc_mid × purchase_mid
 *   worst_purchases = impression.low_count  × ctr_mid × lpv_mid × atc_mid × purchase_mid
 *   best_cpa  = horizon_spend / best_purchases    (low CPM → many impressions → cheap)
 *   worst_cpa = horizon_spend / worst_purchases   (high CPM → few impressions → expensive)
 */
function deriveCpaRange(bands, vm) {
  if (!vm?.dailyCents) return null;
  const horizonDays = vm.durationDays || 7;
  const horizonSpendCents = vm.dailyCents * horizonDays;
  const byStage = new Map(bands.map((b) => [b.stage, b]));
  const impression = byStage.get("impression");
  if (!impression?.low_count || !impression?.high_count) return null;
  if (impression.high_count <= impression.low_count) return null;

  const stageRate = (stage) => {
    const b = byStage.get(stage);
    if (!b || b.low_pct == null || b.high_pct == null) return null;
    return ((b.low_pct + b.high_pct) / 2) / 100;
  };
  const ctr = stageRate("click");
  const lpv = stageRate("lpv");
  const atc = stageRate("atc");
  const purchase = stageRate("purchase");
  if (ctr == null || purchase == null) return null;
  // LPV and ATC are optional — for funnels missing those stages, multiply
  // through with 1.0 so the projection collapses to ctr × purchase.
  const lpvMult = lpv ?? 1;
  const atcMult = atc ?? 1;

  const stackMult = ctr * lpvMult * atcMult * purchase;
  if (stackMult <= 0) return null;
  const bestPurchases = impression.high_count * stackMult;
  const worstPurchases = impression.low_count * stackMult;
  if (bestPurchases <= 0 || worstPurchases <= 0) return null;
  const bestCpa = Math.round(horizonSpendCents / bestPurchases);
  const worstCpa = Math.round(horizonSpendCents / worstPurchases);
  if (worstCpa <= bestCpa) return null;
  // Suppress when the band is too tight to be a meaningful signal — matches
  // the v4 / intake behavior of hiding < 10% spreads as noise.
  const spreadPct = (worstCpa - bestCpa) / Math.max(bestCpa, 1);
  if (spreadPct < 0.1) return null;
  return { low: bestCpa, high: worstCpa };
}

// v5 funnel table — dynamic-length per-stage rows from
// expected_funnel_bands[]. Each row carries its own band, attribution,
// and confidence. Drill-in opens band-source detail + per-ad-set
// comparison. Severity util wired but not yet fired in Phase C
// (FunnelBandRow always passes observed_pct: null).
//
// `perAdSetBands` is the v5 audience.ad_sets[] array; we pluck each
// ad-set's matching band per stage so the drill-in can show side-by-side
// prospecting vs retention bands.
//
// View toggle: "If video" shows the full 6-stage funnel (incl. Hook);
// "If static" hides the Hook row per master §5 (no static-equivalent
// attention metric). Local UI preview only — does not persist to plan_data.
export default function V5FunnelTable({ bands, perAdSetBands, funnelStates, vm }) {
  const [view, setView] = useState("video");
  if (!Array.isArray(bands) || bands.length === 0) return null;
  const stateByStage = new Map((funnelStates || []).map((s) => [s.stage, s]));
  const hasHook = bands.some((b) => b.stage === "hook");
  const visibleBands = view === "static" ? bands.filter((b) => b.stage !== "hook") : bands;
  const cpaRange = deriveCpaRange(bands, vm);
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-3 @min-[420px]:gap-x-5 items-baseline pb-2 border-b border-slate/15">
        {hasHook ? <ViewToggle view={view} onChange={setView} /> : <span />}
        <span className="text-[10px] uppercase tracking-wide text-slate text-right">Projected range</span>
        <span className="text-[10px] uppercase tracking-wide text-slate text-right w-16">Actuals</span>
      </div>
      <div>
        {visibleBands.map((band) => (
          <FunnelBandRow
            key={band.stage}
            band={band}
            funnelState={stateByStage.get(band.stage)}
          />
        ))}
      </div>
      {cpaRange && (
        <p className="text-[11px] text-slate/60 mt-3">
          Honest range given industry CPM variance: cost per sale typically lands{" "}
          <span className="font-medium text-ink/80">{dollars(cpaRange.low)}-{dollars(cpaRange.high)}</span>.
        </p>
      )}
    </div>
  );
}

function ViewToggle({ view, onChange }) {
  return (
    <div className="flex items-baseline gap-2 text-[10px] uppercase tracking-wide">
      <button
        type="button"
        onClick={() => onChange("video")}
        className={`pb-0.5 border-b transition-colors ${
          view === "video" ? "text-ink border-plum" : "text-slate border-transparent hover:text-ink"
        }`}
      >
        If video
      </button>
      <span className="text-slate/40">·</span>
      <button
        type="button"
        onClick={() => onChange("static")}
        className={`pb-0.5 border-b transition-colors ${
          view === "static" ? "text-ink border-plum" : "text-slate border-transparent hover:text-ink"
        }`}
      >
        If static
      </button>
    </div>
  );
}

