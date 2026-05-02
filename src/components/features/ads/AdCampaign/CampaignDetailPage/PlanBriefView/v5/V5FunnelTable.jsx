"use client";

import { useState } from "react";
import FunnelBandRow from "./FunnelBandRow";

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
export default function V5FunnelTable({ bands, perAdSetBands, funnelStates }) {
  const [view, setView] = useState("video");
  if (!Array.isArray(bands) || bands.length === 0) return null;
  const stateByStage = new Map((funnelStates || []).map((s) => [s.stage, s]));
  const hasHook = bands.some((b) => b.stage === "hook");
  const visibleBands = view === "static" ? bands.filter((b) => b.stage !== "hook") : bands;
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
      <div className="grid grid-cols-[1fr_auto_auto] gap-x-5 items-baseline pb-2 border-b border-slate/15">
        {hasHook ? <ViewToggle view={view} onChange={setView} /> : <span />}
        <span className="text-[10px] uppercase tracking-wide text-slate text-right">Projected range</span>
        <span className="text-[10px] uppercase tracking-wide text-slate text-right w-16">Actuals</span>
      </div>
      <div>
        {visibleBands.map((band) => (
          <FunnelBandRow
            key={band.stage}
            band={band}
            perAdSetBands={pluckPerAdSetBands(perAdSetBands, band.stage)}
            funnelState={stateByStage.get(band.stage)}
          />
        ))}
      </div>
      <p className="text-[11px] text-slate/60 mt-3">
        Tap a stage to see its source. {funnelStates?.length ? "Actuals reflect the latest analyzer pass." : "Actuals fill in after launch."}
      </p>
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

function pluckPerAdSetBands(perAdSetBands, stage) {
  if (!Array.isArray(perAdSetBands)) return [];
  return perAdSetBands
    .map((ps) => {
      const match = (ps.expected_funnel_bands || []).find((b) => b.stage === stage);
      if (!match) return null;
      return { role: ps.role, ...match };
    })
    .filter(Boolean);
}
