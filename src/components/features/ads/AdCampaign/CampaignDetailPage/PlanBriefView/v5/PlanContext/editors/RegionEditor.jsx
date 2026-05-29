"use client";

import { useEffect, useState } from "react";
import { SelectDropdown } from "@/components/ui/SelectDropdown";
import PlanFieldModal from "../PlanFieldModal";

// Region picker. Country-level only — multi-region / city / radius
// targeting belongs in Advanced. Save fans the choice across every
// ad-set's geo_locations via buildRegionUpdate in planContextHelpers.
const COUNTRIES = [
  { key: "US", label: "United States" },
  { key: "CA", label: "Canada" },
  { key: "GB", label: "United Kingdom" },
  { key: "AU", label: "Australia" },
  { key: "IE", label: "Ireland" },
  { key: "NZ", label: "New Zealand" },
  { key: "MX", label: "Mexico" },
  { key: "FR", label: "France" },
  { key: "DE", label: "Germany" },
  { key: "ES", label: "Spain" },
  { key: "IT", label: "Italy" },
  { key: "NL", label: "Netherlands" },
  { key: "BR", label: "Brazil" },
  { key: "JP", label: "Japan" },
];

export default function RegionEditor({ isOpen, onClose, currentCountry, onSave }) {
  const [draft, setDraft] = useState(currentCountry || "US");
  useEffect(() => { if (isOpen) setDraft(currentCountry || "US"); }, [isOpen, currentCountry]);

  const options = COUNTRIES.find((c) => c.key === draft)
    ? COUNTRIES
    : [{ key: draft, label: draft }, ...COUNTRIES];

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Region"
      description="The country this campaign targets. Applies to every ad-set."
      onSave={() => onSave(draft)}
      canSave={!!draft && draft !== currentCountry}
    >
      <SelectDropdown value={draft} onChange={setDraft} options={options} size="md" className="w-full" />
    </PlanFieldModal>
  );
}

export function formatRegion(countryCode) {
  const c = COUNTRIES.find((c) => c.key === countryCode);
  return c?.label || countryCode || "—";
}
