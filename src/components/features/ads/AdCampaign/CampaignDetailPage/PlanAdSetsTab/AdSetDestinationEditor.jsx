"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";

const OPTIONS = [
  { key: "INSTANT_FORM", label: "Instant Form", desc: "Leads fill a form inside the ad. No landing page needed." },
  { key: "WEBSITE", label: "Website", desc: "Sends people to your site. The exact link is set on the Ads page. Needs your Meta pixel to track leads." },
];

/**
 * Where this ad set's leads land — an Instant Form (in-ad) or the user's
 * Website. Meta puts the conversion location on the ad set, so two ad sets in
 * one campaign can differ. The website URL itself lives on the Ads page, not
 * here. Switching is a content edit (CTA + framing shift), so the parent runs
 * the regenerate-consent check when creatives already exist.
 */
export default function AdSetDestinationEditor({ isOpen, current, onClose, onSave }) {
  const [choice, setChoice] = useState(current === "INSTANT_FORM" ? "INSTANT_FORM" : "WEBSITE");
  useEffect(() => {
    if (isOpen) setChoice(current === "INSTANT_FORM" ? "INSTANT_FORM" : "WEBSITE");
  }, [isOpen, current]);

  const changed = choice !== (current === "INSTANT_FORM" ? "INSTANT_FORM" : "WEBSITE");

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Where leads land"
      description="An Instant Form collects leads inside the ad. Website sends people to your site."
      onSave={() => onSave(choice)}
      canSave={changed}
    >
      <div className="space-y-2">
        {OPTIONS.map((o) => (
          <button
            key={o.key}
            type="button"
            onClick={() => setChoice(o.key)}
            className={`w-full text-left rounded-md border p-3 transition-colors ${
              choice === o.key ? "border-plum bg-plum/5" : "border-slate/25 hover:border-slate/40"
            }`}
          >
            <span className="text-[13px] font-medium text-ink">{o.label}</span>
            <span className="block text-[12px] text-slate mt-0.5 leading-snug">{o.desc}</span>
          </button>
        ))}
      </div>
    </PlanFieldModal>
  );
}
