"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";

// Audience editor — Advantage+ (Meta finds buyers; recommended in 2026) vs
// detailed targeting (manual age + gender; interest search is a follow-up).
// Under Advantage+, age/gender are only soft hints Meta can exceed, so we
// hide them and set the flag; they apply as hard constraints only in detailed.
const GENDERS = [
  { key: "all", label: "All", value: [] },
  { key: "men", label: "Men", value: [1] },
  { key: "women", label: "Women", value: [2] },
];

function genderKey(genders) {
  if (Array.isArray(genders) && genders.length === 1) {
    if (genders[0] === 1) return "men";
    if (genders[0] === 2) return "women";
  }
  return "all";
}

export default function AudienceEditor({ isOpen, onClose, advantageOn, ageMin, ageMax, genders, onSave }) {
  const [advantage, setAdvantage] = useState(advantageOn !== false);
  const [lo, setLo] = useState(String(ageMin ?? 18));
  const [hi, setHi] = useState(String(ageMax ?? 65));
  const [gKey, setGKey] = useState(genderKey(genders));

  useEffect(() => {
    if (isOpen) {
      setAdvantage(advantageOn !== false);
      setLo(String(ageMin ?? 18));
      setHi(String(ageMax ?? 65));
      setGKey(genderKey(genders));
    }
  }, [isOpen, advantageOn, ageMin, ageMax, genders]);

  const nLo = Number(lo);
  const nHi = Number(hi);
  const ageValid = advantage || (nLo >= 13 && nHi <= 65 && nLo <= nHi);
  const genderValue = GENDERS.find((g) => g.key === gKey)?.value || [];

  const handleSave = () =>
    onSave(advantage ? { advantage: true } : { advantage: false, ageMin: nLo, ageMax: nHi, genders: genderValue });

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Audience"
      description="How Meta finds your buyers. Advantage+ lets Meta target from your product and pixel signals; detailed targeting is manual."
      onSave={handleSave}
      canSave={ageValid}
    >
      <RadioCard
        selected={advantage === true}
        onSelect={() => setAdvantage(true)}
        title="Advantage+ audience"
        description="Meta finds buyers automatically. Recommended — usually beats manual targeting on cost."
      />
      <RadioCard
        selected={advantage === false}
        onSelect={() => setAdvantage(false)}
        title="Detailed targeting"
        description="Set age and gender yourself. More control, but Meta's broad targeting usually wins."
      />
      {advantage === false && (
        <div className="space-y-3 pl-3 border-l-2 border-plum/20">
          <div className="flex items-end gap-3">
            <label className="block flex-1">
              <span className="block text-[12px] text-slate mb-1.5">Min age</span>
              <input
                type="number" inputMode="numeric" value={lo}
                onChange={(e) => setLo(e.target.value.replace(/[^0-9]/g, ""))}
                className="w-full text-[14px] text-ink bg-paper border border-slate/25 rounded-md px-3 py-2 outline-none focus:border-plum focus:ring-1 focus:ring-plum/30 tabular-nums"
              />
            </label>
            <span className="text-[13px] text-slate pb-2.5">to</span>
            <label className="block flex-1">
              <span className="block text-[12px] text-slate mb-1.5">Max age (65 = 65+)</span>
              <input
                type="number" inputMode="numeric" value={hi}
                onChange={(e) => setHi(e.target.value.replace(/[^0-9]/g, ""))}
                className="w-full text-[14px] text-ink bg-paper border border-slate/25 rounded-md px-3 py-2 outline-none focus:border-plum focus:ring-1 focus:ring-plum/30 tabular-nums"
              />
            </label>
          </div>
          <div>
            <span className="block text-[12px] text-slate mb-1.5">Gender</span>
            <div className="flex gap-2">
              {GENDERS.map((g) => (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => setGKey(g.key)}
                  className={`flex-1 text-[13px] rounded-md border px-3 py-2 transition-colors ${
                    gKey === g.key ? "border-plum bg-plum/5 text-ink" : "border-slate/20 text-slate hover:border-slate/40"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
          {!ageValid && <p className="text-[12px] text-apricot">Enter an age range between 13 and 65, min no higher than max.</p>}
          <p className="text-[12px] text-slate">Interest targeting is coming — for now, detailed mode narrows by age and gender.</p>
        </div>
      )}
    </PlanFieldModal>
  );
}
