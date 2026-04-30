"use client";

import ConfidenceLabel from "./ConfidenceLabel";

// Drill-in panel content for one funnel band. Phase C scope:
//  - source attribution verbatim (layer, layer_name, attribution_text, evidence_link)
//  - data_volume + requires (pixel/CAPI prerequisites per master Section 5)
//  - per-ad-set band rows when audience.ad_sets.length > 1
// Out of scope for Phase C (Phase F): likely_consequence_of, per-ad
// breakdown, cluster finding for stage.
export default function BandSourceDrillIn({ band, perAdSetBands }) {
  if (!band) return null;
  const src = band.source || {};
  return (
    <div className="rounded-md bg-slate/3 px-3 py-2 mb-2 text-[12px] space-y-1.5">
      <Row label="Source layer" value={`${src.layer || "—"} · ${src.layer_name || "—"}`} />
      <Row label="Attribution" value={src.attribution_text || "—"} />
      {src.evidence_link && (
        <Row
          label="Evidence"
          value={
            <a href={src.evidence_link} target="_blank" rel="noreferrer" className="text-plum/80 underline decoration-plum/30 underline-offset-2">
              {src.evidence_link}
            </a>
          }
        />
      )}
      {Array.isArray(band.requires) && band.requires.length > 0 && (
        <Row label="Requires" value={band.requires.join(", ")} />
      )}
      <div className="flex items-baseline justify-between pt-1">
        <span className="text-[11px] text-slate/65">Confidence</span>
        <ConfidenceLabel confidence={band.confidence} />
      </div>
      {perAdSetBands && perAdSetBands.length > 0 && (
        <div className="pt-2 border-t border-slate/10 space-y-1">
          <p className="text-[10px] uppercase tracking-wide text-slate/65">Per audience</p>
          {perAdSetBands.map((p, i) => (
            <div key={i} className="flex items-baseline justify-between gap-3">
              <span className="text-[11px] text-ink/65">{p.role}</span>
              <span className="text-[11px] tabular-nums text-ink/80">
                {p.low_pct ?? "—"}–{p.high_pct ?? "—"}%
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div className="grid grid-cols-[100px_1fr] items-baseline gap-3">
      <span className="text-[11px] text-slate/65">{label}</span>
      <span className="text-[11px] text-ink/80 break-words">{value}</span>
    </div>
  );
}
