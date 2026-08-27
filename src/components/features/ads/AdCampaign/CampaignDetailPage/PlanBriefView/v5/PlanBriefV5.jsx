"use client";

import { useCallback, useState } from "react";
import { mutate as globalMutate } from "swr";
import { PencilSquareIcon } from "@heroicons/react/24/outline";
import { useProducts } from "@/hooks/products/useProducts";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { campaignPlanKey, planCacheId } from "@/hooks/campaign/campaignPlanKey";
import { refreshCampaignsList } from "@/hooks/campaign/campaignsListKey";
import CampaignSetupBlock from "./CampaignSetupBlock";
import OfferNote from "./OfferNote";
// import BenchmarksBlock from "./BenchmarksBlock"; // hidden — see the Benchmarks section below
import PriorKnowledge from "../../PriorKnowledge";
import { usePriorKnowledge } from "@/hooks/usePriorKnowledge";
import ProductEditor from "./PlanContext/editors/ProductEditor";
import { pickProductContext } from "./PlanContext/planContextHelpers";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

// v5 plan brief — the "Campaign" tab. Summary preamble (industry + product
// economics + the offer) then the Campaign setup section, which holds Meta
// settings ONLY. Audience + Region live per-ad-set on the Ad Sets tab now,
// mirroring Meta's real structure. updatePlan owns the SWR cache write so
// sibling surfaces re-derive from one place.
export default function PlanBriefV5({ plan, vm, v5, brandKit, cacheCampaignId }) {
  // Lock editing while the creative batch is generating (a half-built plan
  // shouldn't shift under the user), and once pushed to Meta (read-only record).
  const { draft: cohortDraft } = useCohortDraft(plan?.id);
  const generating = getPhaseState(cohortDraft?.locked_state).status === PHASE_STATUSES.GENERATING;
  const isEditable = plan?.status !== "pushed" && !generating;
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
    // The campaign list sorts by plan_updated_at and the PATCH bumps it, so
    // refetch to re-sort the edited plan to the top — switching panel→list
    // in-app won't refetch on its own.
    refreshCampaignsList();
    // A manual strategic edit is recorded in the edit LEDGER (not an immediate
    // re-analysis). Nudge the chat's ledger card to reflect the new entry.
    if (data.edit_ledger && typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("blot:ledger-updated", { detail: { ledger: data.edit_ledger } }));
    }
    return data.plan;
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
      {/* The "Plan" section is gone — its rows moved to where Meta actually keeps
          them: Audience + Region are per-ad-set (Ad Sets tab), Structure/Testing
          dropped (redundant with the Ad Sets + Creatives tabs). The offer is not
          a Meta field at all, so it rides on the product card in the preamble
          above — see OfferNote. The brief now mirrors Meta: Campaign → Ad sets →
          Creatives. */}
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
      {/* Product card. The offer rides here as a footer, next to the margin and
          order size it moves, because Meta has no offer field to put it in. */}
      <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper">
        <div className="flex items-center gap-4 p-4">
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
        <OfferNote offer={planData.offer} />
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
