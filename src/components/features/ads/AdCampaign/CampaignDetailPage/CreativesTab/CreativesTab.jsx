"use client";

import { useMemo } from "react";
import { useCampaignPlan } from "@/hooks/campaign";
import { useBrandKit } from "@/hooks/brand";
import { useProducts } from "@/hooks/products";
import { getCampaignsFromPlan } from "@/lib/ads/draft/getCampaignsFromPlan";
import { getIndustryByLabel } from "@/playbooks/industriesMeta";
import CohortEditor from "./CohortEditor";

/**
 * Creatives step (post-approve, pre-launch).
 *
 * Phase 5C — replaces the prior 4-column drag-and-drop layout with the
 * 3-column cohort editor (left ad nav · center todolist · right placement
 * previews). State lives in creative_cohort_drafts; the editor edits the
 * draft directly via useCohortDraft.
 *
 * Note: the existing useCreativesReadiness export still gates launch via
 * the OLD generated_ads model. Phase 6 will bridge cohort draft → generated_ads
 * at Launch Review time. Until then, the editor is the working surface and
 * launch still pulls from the prior assignment flow.
 */
export default function CreativesTab({ campaign }) {
  const { plan } = useCampaignPlan(campaign?.id);
  const { brandKit } = useBrandKit();
  const { products } = useProducts();

  // Derive seedGroups from plan_data audience structure so the empty state
  // can size the cohort correctly (M cold + N retargeting blank slots).
  const seedGroups = useMemo(() => {
    const campaigns = getCampaignsFromPlan(plan?.plan_data || null);
    const adSets = campaigns.flatMap((c) => c.ad_sets || []);
    if (adSets.length === 0) return null;
    const counts = adSets.reduce((acc, s) => {
      const role = s.role === "retention" ? "retargeting" : "cold";
      acc[role] = (acc[role] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).map(([role, count]) => ({ role, count }));
  }, [plan?.plan_data]);

  if (!plan?.id) {
    return <p className="text-[13px] text-slate/60 p-6">Loading creatives…</p>;
  }

  const industryId = getIndustryByLabel(brandKit?.industry)?.id || null;
  const brandForPreview = {
    industry: industryId,
    business_name: brandKit?.business_name || brandKit?.brand_name || null,
    avatar_url: brandKit?.logo_url || null,
    domain: brandKit?.domain || null,
  };

  // Map products to the slim shape the cohort vision pass + previews need.
  const productsForPreview = (products || []).map((p) => ({
    id: p.id,
    name: p.title || p.name,
    type: p.product_type || "physical_product",
  }));

  const intentForPreview = {
    planned_audience_role: plan?.plan_data?.audience?.audience_role || "cold",
    objective: plan?.plan_data?.campaign?.objective || null,
  };

  return (
    <div className="h-full min-h-0">
      <CohortEditor
        planId={plan.id}
        brand={brandForPreview}
        products={productsForPreview}
        intent={intentForPreview}
        seedGroups={seedGroups}
      />
    </div>
  );
}
