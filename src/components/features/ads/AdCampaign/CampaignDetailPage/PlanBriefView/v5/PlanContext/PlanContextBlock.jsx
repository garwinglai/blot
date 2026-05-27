"use client";

import { useCallback, useState } from "react";
import { mutate as globalMutate } from "swr";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { useProducts } from "@/hooks/products/useProducts";
import { resolveListFromPlan } from "@/lib/audiences/resolveListFromPlan";
import PlanContextRow from "./PlanContextRow";
import BudgetEditor, { formatBudget } from "./editors/BudgetEditor";
import ScheduleEditor, { formatSchedule } from "./editors/ScheduleEditor";
import ProductEditor, { formatProduct } from "./editors/ProductEditor";
import RegionEditor, { formatRegion } from "./editors/RegionEditor";
import CustomerListEditor, { formatCustomerList } from "./editors/CustomerListEditor";
import { pickCurrentCountry, buildRegionUpdate, pickProductContext, pickBudgetContext } from "./planContextHelpers";

// Summary context block. Each row shows the current value read-only with
// an Edit button that opens the field's modal. Modals own their own form
// state; on Save they call the save function passed in here, which PATCHes
// the plan and mutates the SWR cache so sibling surfaces (Estimated
// profitability, monitoring) re-derive. Save fns THROW on failure so the
// modal stays open with the inline error.
export default function PlanContextBlock({ plan, vm, brandKit }) {
  const planData = plan?.plan_data || {};
  const isEditable = plan?.status !== "pushed";
  const cacheKey = plan?.campaign_id ? `/api/campaigns/${plan.campaign_id}/plan` : null;
  const [openModal, setOpenModal] = useState(null);

  const { lists } = useCustomerLists(true);
  const { products } = useProducts();
  const resolved = resolveListFromPlan(planData, lists);
  const attachedList = resolved?.list || null;

  const updatePlan = useCallback(async (updates) => {
    if (!plan?.id) throw new Error("Plan id missing");
    const res = await fetch(`/api/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_data: updates }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.plan) throw new Error(data?.error || `Save failed (${res.status})`);
    if (cacheKey) globalMutate(cacheKey, { plan: data.plan }, { revalidate: false });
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
  }, [plan?.id, cacheKey]);

  const close = () => setOpenModal(null);
  const open = (name) => () => setOpenModal(name);

  const industry = brandKit?.business?.industry || null;
  const product = pickProductContext({ planData, vm, brandKit, products });
  const productAside = buildProductAside(product);
  const budget = pickBudgetContext({ planData, vm });
  const currentCountry = pickCurrentCountry(planData);
  const schedule = planData.schedule || vm?.campaign?.schedule || null;

  return (
    <div>
      <div>
        {industry && (
          <PlanContextRow label="Industry">
            <span className="text-ink">{industry}</span>
            <span className="text-slate text-[12px]">· edit in Brand Kit</span>
          </PlanContextRow>
        )}
        <PlanContextRow label="Region" onEdit={isEditable ? open("region") : null}>
          <span className="text-ink">{formatRegion(currentCountry)}</span>
        </PlanContextRow>
        <PlanContextRow label="Budget" onEdit={isEditable ? open("budget") : null}>
          <span className="text-ink">{formatBudget(budget.dailyCents, budget.durationDays)}</span>
        </PlanContextRow>
        <PlanContextRow label="Schedule" onEdit={isEditable ? open("schedule") : null}>
          <span className="text-ink">{formatSchedule(schedule)}</span>
        </PlanContextRow>
        <PlanContextRow label="Product" aside={productAside} onEdit={isEditable ? open("product") : null}>
          <span className="text-ink">{formatProduct(product)}</span>
        </PlanContextRow>
        {attachedList && (
          <PlanContextRow label="Customer list" onEdit={isEditable ? open("customer_list") : null}>
            <span className="text-ink">{formatCustomerList(attachedList)}</span>
          </PlanContextRow>
        )}
      </div>

      <RegionEditor
        isOpen={openModal === "region"}
        onClose={close}
        currentCountry={currentCountry}
        onSave={(country) => updatePlan(buildRegionUpdate(planData, country))}
      />
      <BudgetEditor
        isOpen={openModal === "budget"}
        onClose={close}
        dailyCents={budget.dailyCents}
        durationDays={budget.durationDays}
        onSave={updatePlan}
      />
      <ScheduleEditor
        isOpen={openModal === "schedule"}
        onClose={close}
        schedule={schedule}
        onSave={updatePlan}
      />
      <ProductEditor
        isOpen={openModal === "product"}
        onClose={close}
        priceCents={product.priceCents}
        aovCents={product.aovCents}
        marginPercent={product.marginPercent}
        onSave={updatePlan}
      />
      <CustomerListEditor
        isOpen={openModal === "customer_list"}
        onClose={close}
        currentListId={attachedList?.id || null}
        onSave={swapCustomerList}
      />
    </div>
  );
}

function buildProductAside({ aovCents, marginPercent } = {}) {
  if (!aovCents || marginPercent == null) return null;
  const profit = Math.round((aovCents * marginPercent) / 100 / 100);
  return `$${profit.toLocaleString()} profit per sale`;
}
