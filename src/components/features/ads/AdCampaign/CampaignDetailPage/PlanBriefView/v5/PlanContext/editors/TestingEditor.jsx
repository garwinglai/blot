"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";

// Testing editor — plan-level AD count only. The plan commits how many ads to
// test; how many distinct ANGLES those ads split across is decided later, in
// the creative phase (Build Ads), sized to the budget. So this editor no longer
// takes an angle count — editing it here would re-introduce the second number
// that used to drift against what the creative phase actually builds.
export default function TestingEditor({ isOpen, onClose, adCount, onSave }) {
  const [ads, setAds] = useState("");

  useEffect(() => {
    if (isOpen) setAds(adCount ? String(adCount) : "");
  }, [isOpen, adCount]);

  const d = Number(ads);
  const validAds = Number.isInteger(d) && d >= 1 && d <= 50;
  const changed = d !== adCount;

  const handleSave = () => onSave({ test_structure: { ad_count: d } });

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Ads to test"
      description="How many ads Blot tests. The angles they split across are chosen when you build the creatives, sized to your budget."
      onSave={handleSave}
      canSave={validAds && changed}
    >
      <NumberField label="Ads" value={ads} onChange={setAds} placeholder="4" hint="Total ads to test (1–50)" />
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
