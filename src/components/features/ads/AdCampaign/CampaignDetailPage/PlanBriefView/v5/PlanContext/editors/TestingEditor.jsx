"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";

// Testing editor — plan-level angle + ad counts. Writes test_structure
// (deep-merged, siblings preserved). Per-ad-set creative_brief.ad_count is
// left untouched by design: it's the realized per-set split, recomputed at
// creative-generation time, not here.
export default function TestingEditor({ isOpen, onClose, angleCount, adCount, onSave }) {
  const [angles, setAngles] = useState("");
  const [ads, setAds] = useState("");

  useEffect(() => {
    if (isOpen) {
      setAngles(angleCount ? String(angleCount) : "");
      setAds(adCount ? String(adCount) : "");
    }
  }, [isOpen, angleCount, adCount]);

  const a = Number(angles);
  const d = Number(ads);
  const validAngles = Number.isInteger(a) && a >= 1 && a <= 20;
  const validAds = Number.isInteger(d) && d >= 1 && d <= 50;
  const enoughAds = !validAngles || !validAds || d >= a;
  const changed = a !== angleCount || d !== adCount;

  const handleSave = () =>
    onSave({ test_structure: { angles_planned: a, ad_count: d, ads_per_angle: Math.ceil(d / a) } });

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Testing"
      description="How many creative angles Blot tests, and how many ads it generates across them."
      onSave={handleSave}
      canSave={validAngles && validAds && enoughAds && changed}
    >
      <NumberField label="Angles" value={angles} onChange={setAngles} placeholder="4" hint="Distinct creative pitches (1–20)" />
      <NumberField label="Ads" value={ads} onChange={setAds} placeholder="8" hint="Total ad variants across all angles (1–50)" />
      {validAngles && validAds && enoughAds && (
        <p className="text-[12px] text-slate">~{Math.ceil(d / a)} ads per angle</p>
      )}
      {validAngles && validAds && !enoughAds && (
        <p className="text-[12px] text-apricot">Ads should be at least as many as angles.</p>
      )}
    </PlanFieldModal>
  );
}

function NumberField({ label, value, onChange, placeholder, hint }) {
  return (
    <label className="block">
      <span className="block text-[12px] text-slate mb-1.5">{label}</span>
      <input
        type="number"
        inputMode="numeric"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ""))}
        placeholder={placeholder}
        className="w-full text-[14px] text-ink bg-paper border border-slate/25 rounded-md px-3 py-2 outline-none tabular-nums focus:border-plum focus:ring-1 focus:ring-plum/30"
      />
      {hint && <span className="block text-[11px] text-slate/70 mt-1">{hint}</span>}
    </label>
  );
}
