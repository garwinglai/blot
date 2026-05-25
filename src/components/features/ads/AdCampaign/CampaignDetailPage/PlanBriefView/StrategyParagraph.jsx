"use client";

import BetLine from "./v5/BetLine";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

// Curated Summary copy for the plan view. Opens with the user's product and
// industry so they know their intake landed, then states the structure
// (campaigns / audience groups / angles / creatives) so they know what's
// been drafted for them. Lives at the top of the plan — the rest of the
// brief is the supporting detail behind this paragraph.
export default function StrategyParagraph({ vm, bet, brandKit }) {
  if (!vm) return null;

  const audienceCount = vm.adSetCount || 1;
  // Source of truth for both counts is getAdAndAngleCounts. The helper
  // reads v5 test_structure first, falls back to v4 creative_capacity.
  // We shim a plan_data-shaped object from the vm — both surfaces are now
  // exposed on the v4 vm, so the helper gets the same numbers as the
  // server-side [CREATIVE PHASE] system block. If the helper returns 0,
  // we omit the structure line entirely rather than fabricating — the
  // prior `|| 5` fallback produced phantom angle counts that disagreed
  // with every other surface in the app.
  const planDataShim = {
    test_structure: vm.testStructure || null,
    ad_sets: vm.adSets,
    creative_capacity: vm.creativeCapacity || null,
  };
  const { adCount: totalAds, angleCount } = getAdAndAngleCounts(planDataShim);
  const creatives = totalAds || angleCount;
  const hasStructure = angleCount > 0 && creatives > 0;

  const productName = vm.product?.name || vm.campaign?.product || null;
  const industry = brandKit?.business?.industry || null;
  const businessName = brandKit?.business?.name || null;

  const opener = buildOpener({ productName, industry, businessName });
  const audienceWord = audienceCount === 1 ? "audience group" : "audience groups";
  const angleWord = angleCount === 1 ? "angle" : "angles";
  const creativeWord = creatives === 1 ? "ad creative" : "ad creatives";

  return (
    <div className="space-y-2.5">
      {bet && <BetLine bet={bet} />}
      <p className="text-[14px] text-ink/85 leading-relaxed">
        {opener}, my suggestion is to set up{" "}
        <strong className="text-ink font-medium">1 campaign</strong> to test against{" "}
        <strong className="text-ink font-medium">{audienceCount} {audienceWord}</strong>
        {hasStructure && (
          <>
            {" "}with{" "}
            <strong className="text-ink font-medium">{angleCount} {angleWord}</strong>, generating{" "}
            <strong className="text-ink font-medium">{creatives} {creativeWord}</strong>
          </>
        )}
        . This structure is shaped to your business and budget — enough variety for Meta to find a winner without spreading spend so thin nothing learns.
      </p>
    </div>
  );
}

function buildOpener({ productName, industry, businessName }) {
  if (productName && industry) {
    return `Based on what I learned from your intake and analysis of ${productName} for your business in the ${industry} space`;
  }
  if (productName) {
    return `Based on what I learned from your intake and analysis of ${productName}`;
  }
  if (industry) {
    return `Based on what I learned from your intake and your business in the ${industry} space`;
  }
  if (businessName) {
    return `Based on what I learned from your intake and ${businessName}`;
  }
  return "Based on what I learned from your intake";
}
