"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";

// Lead destination editor — where a lead is captured. Campaign-wide by Meta
// rule (the type lives on the ad set, so every ad in this campaign shares it;
// the specific URL / form stays per-ad in the Creatives step). WEBSITE needs a
// pixel; INSTANT_FORM needs a Facebook page + a form (built in chat).
const OPTIONS = [
  {
    key: "WEBSITE",
    label: "Website lead form",
    desc: "Leads fill out a form on your site; Meta optimizes on the pixel LEAD event. You own the data and can retarget. Needs a landing page + pixel.",
  },
  {
    key: "INSTANT_FORM",
    label: "Instant Form (in-ad)",
    desc: "Meta's native form opens inside the ad — no website needed, highest mobile completion. Needs a Facebook page and a form (Blot builds it in chat).",
  },
];

export default function DestinationEditor({ isOpen, onClose, currentLocation, onSave }) {
  const [location, setLocation] = useState(currentLocation || "INSTANT_FORM");

  useEffect(() => {
    if (isOpen) setLocation(currentLocation || "INSTANT_FORM");
  }, [isOpen, currentLocation]);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Lead destination"
      description="Where leads are captured. This applies to every ad in the campaign — Meta sets it on the ad set. The specific form or URL is set per ad in the Creatives step."
      onSave={() => onSave(location)}
      canSave={!!location && location !== currentLocation}
    >
      {OPTIONS.map((o) => (
        <RadioCard
          key={o.key}
          selected={location === o.key}
          onSelect={() => setLocation(o.key)}
          title={o.label}
          description={o.desc}
        />
      ))}
    </PlanFieldModal>
  );
}
