"use client";

import { useCallback, useState } from "react";
import { mutate as globalMutate } from "swr";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { useProducts } from "@/hooks/products/useProducts";
import { campaignPlanKey, planCacheId } from "@/hooks/campaign/campaignPlanKey";
import PlanBlock from "./PlanBlock";
import CampaignSetupBlock from "./CampaignSetupBlock";
// import BenchmarksBlock from "./BenchmarksBlock"; // hidden — see the Benchmarks section below
import PriorKnowledge from "../../PriorKnowledge";
import { usePriorKnowledge } from "@/hooks/usePriorKnowledge";
import ProductEditor from "./PlanContext/editors/ProductEditor";
import { pickProductContext } from "./PlanContext/planContextHelpers";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

// v5 plan brief — Summary preamble (industry + product economics) then
// two editable sections: Campaign setup (Meta-level mechanics) and Plan
// (strategy + audience + region + testing scale). Benchmarks + Advanced
// follow. Mutation callbacks (updatePlan, swapCustomerList) are owned
// here and threaded to whichever block holds the editor — keeps the SWR
// cache write in one place so sibling surfaces re-derive.
export default function PlanBriefV5({ plan, vm, v5, brandKit, cacheCampaignId }) {
  const isEditable = plan?.status !== "pushed";
  // Write edits back to the exact key useCampaignPlan loaded the plan under.
  // cacheCampaignId is threaded from the loader; the plan-field fallbacks keep
  // this correct if a caller forgets to pass it. plan.campaign_id alone is null
  // for unpushed drafts, which is why edits silently failed to refresh the UI.
  const cacheKey = campaignPlanKey(planCacheId({ campaignId: cacheCampaignId, plan }));

  const updatePlan = useCallback(async (updates, options = {}) => {
    if (!plan?.id) throw new Error("Plan id missing");
    const body = { plan_data: updates };
    if (options.regenerate) body.regenerate = options.regenerate;
    const res = await fetch(`/api/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.plan) throw new Error(data?.error || `Save failed (${res.status})`);
    if (cacheKey) globalMutate(cacheKey, { plan: data.plan }, { revalidate: false });
    // The plans list keys on "campaigns-list" and sorts by plan_updated_at.
    // The PATCH bumps that timestamp, so refetch the list to re-sort the edited
    // plan to the top — switching panel→list in-app won't refetch on its own.
    globalMutate("campaigns-list");
  }, [plan?.id, cacheKey]);

  const swapCustomerList = useCallback(async (listId) => {
    if (!plan?.id) throw new Error("Plan id missing");
    const res = await fetch(`/api/plans/${plan.id}/customer-list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer_list_id: listId }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.plan) throw new Error(data?.error || `Swap failed (${res.status})`);
    if (cacheKey) globalMutate(cacheKey, { plan: data.plan }, { revalidate: false });
    globalMutate("campaigns-list");
  }, [plan?.id, cacheKey]);

  if (!vm || !v5) return null;

  return (
    <div className="space-y-10">
      <SummaryPreamble
        plan={plan}
        vm={vm}
        v5={v5}
        brandKit={brandKit}
        isEditable={isEditable}
        updatePlan={updatePlan}
      />
      <Section id="campaign-setup" title="Campaign setup">
        <CampaignSetupBlock
          plan={plan}
          vm={vm}
          v5={v5}
          isEditable={isEditable}
          updatePlan={updatePlan}
        />
      </Section>
      <Section id="plan" title="Plan">
        <PlanBlock
          plan={plan}
          v5={v5}
          isEditable={isEditable}
          updatePlan={updatePlan}
          swapCustomerList={swapCustomerList}
        />
      </Section>
      {/* Benchmarks section hidden — restore by uncommenting this + the import:
      <Section id="benchmarks" title="Benchmarks">
        <BenchmarksBlock plan={plan} />
      </Section>
      */}
      <PriorKnowledgeSection plan={plan} v5={v5} />
    </div>
  );
}

// This product's past-campaign learnings, as a self-contained disclosure card.
// Renders nothing (no header, no gap) when the product has no completed campaigns
// — the hook returns null and the block bails, so first-time products show clean.
function PriorKnowledgeSection({ plan, v5 }) {
  const productId = plan?.plan_data?.product_focus?.product_id || plan?.plan_data?.product_id || null;
  const objective = v5?.campaigns?.[0]?.objective || v5?.objective || null;
  const priors = usePriorKnowledge(productId, objective);
  if (!priors) return null;
  return <PriorKnowledge priors={priors} />;
}

function Section({ id, title, children }) {
  return (
    <section id={id} className="scroll-mt-6">
      {title && <h2 className="text-[15px] font-semibold text-ink mb-2">{title}</h2>}
      {children}
    </section>
  );
}

// Summary preamble — deterministic Blot-voiced brief (industry, product,
// test scale, objective) above a product card with thumbnail, economics,
// and inline edit. Brief generation is template-driven from plan_data
// fields; no LLM call needed since the strategist doesn't emit a free-text
// summary today. Brand presence comes from the plum left accent on the
// product card, matching the rest of the sections below.
function SummaryPreamble({ plan, vm, v5, brandKit, isEditable, updatePlan }) {
  const planData = plan?.plan_data || {};
  const { products } = useProducts();
  const [open, setOpen] = useState(false);

  const industry = brandKit?.business?.industry || null;
  const product = pickProductContext({ planData, vm, brandKit, products });
  const productRow = product.name
    ? products?.find((p) => p?.title?.toLowerCase().trim() === product.name.toLowerCase().trim())
    : null;
  const thumbnail = productRow?.images?.[0]?.url || null;
  const productName = product.name || productRow?.title || "your product";

  const objective = v5?.campaigns?.[0]?.objective || v5?.objective;
  const { adCount, angleCount } = getAdAndAngleCounts(planData);
  const durationDays = vm?.durationDays || planData?.schedule?.duration_days;
  const brief = buildBrief({ industry, productName, objective, angleCount, adCount, durationDays });

  const priceLabel = product.priceCents != null ? `$${Math.round(product.priceCents / 100).toLocaleString()} product` : null;
  const aovLabel = product.aovCents != null ? `$${Math.round(product.aovCents / 100).toLocaleString()} AOV` : null;
  const marginLabel = product.marginPercent != null ? `${product.marginPercent}% margin` : null;
  const economicsLine = [priceLabel, aovLabel, marginLabel].filter(Boolean).join(" · ");

  return (
    <div className="space-y-4">
      <p className="text-[14px] text-ink leading-relaxed">{brief}</p>
      <div className="flex items-center gap-4 p-4 rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper">
        {thumbnail ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={thumbnail}
            alt={productName}
            className="w-14 h-14 rounded-md object-cover shrink-0 bg-slate/10"
          />
        ) : (
          <div className="w-14 h-14 rounded-md bg-slate/10 shrink-0 flex items-center justify-center text-[10px] text-slate/60">
            No image
          </div>
        )}
        <div className="min-w-0 flex-1">
          <p className="text-[14px] font-medium text-ink truncate">{productName}</p>
          {economicsLine && <p className="text-[12px] text-slate mt-0.5">{economicsLine}</p>}
        </div>
        {isEditable && product.priceCents != null && (
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="shrink-0 inline-flex items-center gap-1 text-[12px] text-slate hover:text-plum px-2 py-1 rounded-md hover:bg-plum/5 transition-colors"
          >
            <PencilSquareIcon className="w-3.5 h-3.5" />
            Edit
          </button>
        )}
      </div>
      <ProductEditor
        isOpen={open}
        onClose={() => setOpen(false)}
        priceCents={product.priceCents}
        aovCents={product.aovCents}
        marginPercent={product.marginPercent}
        onSave={updatePlan}
      />
    </div>
  );
}

function buildBrief({ industry, productName, objective, angleCount, adCount, durationDays }) {
  const objLabel = objective === "OUTCOME_SALES" ? "Sales"
    : objective === "OUTCOME_LEADS" ? "Leads"
    : objective === "OUTCOME_APP_PROMOTION" ? "App installs"
    : objective === "OUTCOME_TRAFFIC" ? "Traffic"
    : objective === "OUTCOME_AWARENESS" ? "Awareness"
    : objective === "OUTCOME_ENGAGEMENT" ? "Engagement"
    : null;

  const subject = industry
    ? `your ${industry} business`
    : productName && productName !== "your product"
      ? productName
      : "your business";

  const testScale = angleCount > 0 && adCount > 0
    ? `tests ${angleCount} angle${angleCount === 1 ? "" : "s"} across ${adCount} ad${adCount === 1 ? "" : "s"}`
    : "runs a creative test";

  const lead = durationDays
    ? `This ${durationDays}-day plan ${testScale}`
    : `This plan ${testScale}`;

  const goalSuffix = objLabel ? ` to drive ${objLabel}` : "";

  return `${lead}${goalSuffix} for ${subject}. Use the chat to refine the strategy, or edit any field below directly.`;
}
