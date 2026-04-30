"use client";

import { useState } from "react";
import ConfidenceLabel from "./ConfidenceLabel";
import BandSourceDrillIn from "./BandSourceDrillIn";
import { computeStageSeverity } from "./severity";

// Stage-label dictionary per master Section 5 funnel taxonomy. Plain
// language; the underlying band.stage stays the canonical id.
const STAGE_LABEL = {
  impression: "Impressions",
  hook: "Hook (3-sec view)",
  click: "Outbound clicks",
  lpv: "Landing page views",
  atc: "Add to cart",
  purchase: "Purchase",
};

function fmtPctRange(low, high) {
  if (low == null || high == null) return "—";
  const lo = low < 1 ? low.toFixed(2) : Math.round(low);
  const hi = high < 1 ? high.toFixed(2) : Math.round(high);
  return `${lo}–${hi}%`;
}

// Per-stage row used by FunnelChart (v5 path) and BandSourceDrillIn.
// Always passes observed_pct: null in Phase C — severity returns
// "unmeasured", row renders projected band only. Phase D-F wires real
// observed values.
export default function FunnelBandRow({ band, perAdSetBands }) {
  const [open, setOpen] = useState(false);
  if (!band) return null;
  const severity = computeStageSeverity({
    observed_pct: null,
    low_pct: band.low_pct,
    high_pct: band.high_pct,
    requires_met: undefined,
  });
  const label = STAGE_LABEL[band.stage] || band.stage;
  const hasDrill = !!band.source || (perAdSetBands && perAdSetBands.length > 0);
  return (
    <div className="border-b border-slate/8 last:border-b-0">
      <button
        type="button"
        onClick={() => hasDrill && setOpen((v) => !v)}
        className={`w-full grid grid-cols-[1fr_auto_auto] gap-x-4 items-baseline py-2 text-left ${hasDrill ? "hover:bg-slate/3" : "cursor-default"}`}
      >
        <span className="text-[12px] text-ink/75">{label}</span>
        <span className="text-[13px] tabular-nums text-ink font-medium">{fmtPctRange(band.low_pct, band.high_pct)}</span>
        <span className="text-[13px] text-slate/40 tabular-nums w-16 text-right">—</span>
      </button>
      <div className="flex items-baseline justify-between gap-3 pb-2 -mt-1">
        <span className="text-[11px] text-slate/65 truncate">{band.source?.attribution_text || ""}</span>
        <ConfidenceLabel confidence={band.confidence} />
      </div>
      {open && hasDrill && <BandSourceDrillIn band={band} perAdSetBands={perAdSetBands} />}
      {/* severity reserved for Phase D-F */}
      <span data-severity={severity} className="hidden" />
    </div>
  );
}
