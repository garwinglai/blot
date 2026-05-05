"use client";

import AovSourceBadge from "@/components/shared/AovSourceBadge";

// Frozen-at-approval source inputs per master Section 4. Read-only here.
// Drift detection (comparing to current brandKit / product / pixel) and
// the regeneration banner are Phase F.
function fmtDollars(cents) {
  if (cents == null) return "—";
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

function fmtGeo(geo) {
  if (!geo || typeof geo !== "object") return "—";
  const countries = Array.isArray(geo.countries) ? geo.countries : [];
  const states = Array.isArray(geo.states) ? geo.states : [];
  if (countries.length === 0 && states.length === 0) return "—";
  if (states.length > 0) return `${countries.join(", ")} (${states.length} state${states.length === 1 ? "" : "s"})`;
  return countries.join(", ");
}

function fmtSnapshotAt(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return String(iso);
  }
}

export default function SourceInputsSnapshotCard({ snapshot }) {
  if (!snapshot) return null;
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
      <Row label="Industry" value={snapshot.industry || "—"} />
      <Row label="Sub-niche" value={snapshot.sub_niche || "—"} />
      <Row label="Business model" value={snapshot.business_model || "—"} />
      <Row
        label="Average order value"
        value={
          <span className="inline-flex items-center">
            {fmtDollars(snapshot.aov_cents)}
            <AovSourceBadge provenance={snapshot.aov_provenance} />
          </span>
        }
      />
      <Row label="Margin" value={snapshot.margin_percent != null ? `${snapshot.margin_percent}%` : "—"} />
      <Row label="Pixel" value={snapshot.pixel_id || "—"} />
      <Row label="Geo" value={fmtGeo(snapshot.geo)} />
      <Row label="Snapshot taken" value={fmtSnapshotAt(snapshot.snapshot_at)} />
    </dl>
  );
}

function Row({ label, value }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-[11px] text-slate/65">{label}</dt>
      <dd className="text-[12px] text-ink/80 break-all text-right">{value}</dd>
    </div>
  );
}
