"use client";

import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import CampaignCard from "./CampaignCard";

const STRUCTURE_EXPLANATIONS = {
  DCO: "Meta tests combinations of your images and headlines automatically",
  ABO_CBO: "Split into testing and scaling campaigns for systematic creative optimization",
  ADVANTAGE_PLUS: "Single campaign with Meta's Advantage+ optimization",
};

export default function CampaignStructureSection({ data }) {
  const campaigns = getCampaignsFromPlan(data);
  const structureType = data?.structure_decision?.structure;
  const explanation = STRUCTURE_EXPLANATIONS[structureType] || data?.structure_decision?.reasoning;

  if (campaigns.length === 0) return null;

  // DCO: show component counts
  if (structureType === "DCO") {
    const spec = campaigns[0]?.creative_spec;
    return (
      <div className="space-y-2">
        <p className="text-[12px] font-medium text-slate uppercase tracking-wide">Campaign Structure</p>
        <p className="text-[13px] text-ink/70">
          Dynamic Creative — {spec ? `${spec.images} images, ${spec.headlines} headlines, ${spec.descriptions} descriptions` : "component testing"}.{" "}
          {explanation}
        </p>
      </div>
    );
  }

  // Multi-campaign: show cards
  return (
    <div className="space-y-2">
      <p className="text-[12px] font-medium text-slate uppercase tracking-wide">Campaign Structure</p>
      {explanation && <p className="text-[13px] text-ink/70 mb-2">{explanation}</p>}
      <div className="space-y-1.5">
        {campaigns.map((c, i) => (
          <CampaignCard key={i} campaign={c} />
        ))}
      </div>
    </div>
  );
}
