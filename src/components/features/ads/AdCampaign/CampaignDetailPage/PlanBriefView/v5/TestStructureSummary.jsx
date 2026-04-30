"use client";

// Test structure summary — Option A is v1 default per master Section 8.
// Option B (multi-ad-set within ASC) only surfaces in restraint[] when
// daily budget < 3× learning floor; user override required.
const STRUCTURE_LABEL = {
  A_multi_ad_single_adset: "Multi-ad single ad set",
  B_multi_adset_within_asc: "Multi-ad-set within ASC",
};

export default function TestStructureSummary({ testStructure }) {
  if (!testStructure) return null;
  const ts = testStructure;
  const optionLabel = STRUCTURE_LABEL[ts.structure_option] || ts.structure_option || "—";
  const angles = Array.isArray(ts.angles_under_test) ? ts.angles_under_test : [];
  const hooks = Array.isArray(ts.hooks_under_test) ? ts.hooks_under_test : [];
  const planned = ts.angles_planned ?? "—";
  const adCount = ts.ad_count ?? "—";
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3 space-y-2">
      <p className="text-[10px] uppercase tracking-wide text-slate">Test structure</p>
      <div className="grid grid-cols-3 gap-3 text-[12px]">
        <Stat label="Structure" value={optionLabel} />
        <Stat label="Ads" value={adCount} />
        <Stat label="Angles planned" value={planned} />
      </div>
      {angles.length > 0 && (
        <div className="pt-1 border-t border-slate/8">
          <p className="text-[11px] text-slate/65 mb-1">Angles under test ({angles.length})</p>
          <ul className="space-y-0.5">
            {angles.map((a, i) => (
              <li key={i} className="text-[12px] text-ink/75">{a.hypothesis || a.angle_id}</li>
            ))}
          </ul>
        </div>
      )}
      {hooks.length > 0 && (
        <p className="text-[11px] text-slate/65">{hooks.length} hook variants under test</p>
      )}
    </div>
  );
}

function Stat({ label, value }) {
  return (
    <div>
      <p className="text-[10px] uppercase tracking-wide text-slate/65">{label}</p>
      <p className="text-[13px] text-ink font-medium">{value}</p>
    </div>
  );
}
