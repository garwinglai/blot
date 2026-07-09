"use client";

import { useState } from "react";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import { resolveListFromPlan } from "@/lib/audiences/resolveListFromPlan";
import PlanContextRow from "./PlanContext/PlanContextRow";
import CustomerListEditor, { formatCustomerList } from "./PlanContext/editors/CustomerListEditor";
import TestingEditor from "./PlanContext/editors/TestingEditor";
import RegionEditor from "./PlanContext/editors/RegionEditor";
import AudienceEditor from "./PlanContext/editors/AudienceEditor";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { formatGeoSummary, formatLocalAddressLabel } from "@/lib/ads/plan/helpers/geoSummary";
import { buildAudienceUpdate } from "@/lib/ads/plan/planEditTransforms";

// "Plan" block — the strategy: what's being tested (Testing), against whom
// (Structure + Audience), and where (Region). Customer list is folded into
// the Audience row as an inline clickable that opens the swap modal, since
// it's a Meta custom-audience decision the user thinks of as part of "who
// is this targeting?". Region stays last as the broader market scope.
export default function PlanBlock({ plan, v5, isEditable, updatePlan, swapCustomerList }) {
  const planData = plan?.plan_data || {};
  const [openModal, setOpenModal] = useState(null);

  const { lists } = useCustomerLists(true);
  const resolved = resolveListFromPlan(planData, lists);
  const attachedList = resolved?.list || null;

  const campaign = v5?.campaigns?.[0];
  const adSets = Array.isArray(campaign?.ad_sets) ? campaign.ad_sets : [];
  const geoSummary = formatGeoSummary(planData);
  const localAddressLabel = formatLocalAddressLabel(planData);

  const { adCount, angleCount } = getAdAndAngleCounts(planData);
  const perAdSet = adSets
    .map((a) => ({ role: a.role || a.audience_type, count: Number(a?.creative_brief?.ad_count) || 0 }))
    .filter((s) => s.count > 0);
  // ad_count is the strategic test size (budget-recommended). When the user
  // brought some of their own creatives, show the breakdown — how many ads are
  // theirs vs. how many Blot will generate — and point them to the Creatives
  // step. With none shared, show the budget-recommended angle/ad split.
  const userCreativeCount = Number(planData.user_creative_count) || 0;
  const generatedCount = Math.max(0, adCount - userCreativeCount);
  const distribution = buildDistributionLabel(perAdSet);
  let testingValue;
  let testingAside;
  if (userCreativeCount > 0) {
    testingValue = generatedCount > 0
      ? `${adCount} ads — ${userCreativeCount} yours, ${generatedCount} to generate`
      : `${adCount} ad${adCount === 1 ? "" : "s"} (yours)`;
    testingAside = "Keep, swap, or add to these in the Creatives step.";
  } else {
    testingValue = buildTestingValue({ angleCount, adCount });
    testingAside = angleCount > 0 ? (
      <>
        Each angle is a different creative pitch — Blot tests them in parallel to find which one resonates.
        {distribution && <div className="mt-1 text-slate/70">{distribution}</div>}
      </>
    ) : (
      <>
        The angles these ads test get chosen when you build the creatives, sized to your budget.
        {distribution && <div className="mt-1 text-slate/70">{distribution}</div>}
      </>
    );
  }

  const offerSummary = buildOfferSummary(planData.offer);
  const structureLabel = buildStructureLabel(adSets);
  const audienceApproach = pickAudienceApproach(adSets);
  const firstTargeting = adSets[0]?.targeting || {};
  const advantageOn = adSets.length ? adSets.every((a) => a?.targeting?.advantage_audience) : true;

  const close = () => setOpenModal(null);
  const open = (name) => () => setOpenModal(name);

  return (
    <div>
      <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper overflow-hidden [&>*]:px-4">
        {structureLabel && (
          <PlanContextRow label="Structure" complete>
            <span className="text-ink">{structureLabel}</span>
          </PlanContextRow>
        )}
        {audienceApproach && (
          <PlanContextRow
            label="Audience"
            aside={audienceApproach.aside}
            onEdit={isEditable ? open("audience") : null}
            complete
          >
            <span className="text-ink">{audienceApproach.label}</span>
            {attachedList && (
              <>
                <span className="text-ink">and</span>
                {isEditable ? (
                  <button
                    type="button"
                    onClick={open("customer_list")}
                    className="text-plum hover:underline underline-offset-2"
                  >
                    {formatCustomerList(attachedList)}
                  </button>
                ) : (
                  <span className="text-ink">{formatCustomerList(attachedList)}</span>
                )}
              </>
            )}
          </PlanContextRow>
        )}
        {testingValue && (
          <PlanContextRow label="Testing" aside={testingAside} onEdit={isEditable ? open("testing") : null} complete>
            <span className="text-ink">{testingValue}</span>
          </PlanContextRow>
        )}
        {offerSummary && (
          <PlanContextRow label="Offer" aside={offerSummary.aside || undefined} complete>
            <span className="text-ink">{offerSummary.value}</span>
          </PlanContextRow>
        )}
        <PlanContextRow label="Region" aside={localAddressLabel || undefined} onEdit={isEditable ? open("region") : null} complete={!!geoSummary}>
          <span className="text-ink">{geoSummary}</span>
        </PlanContextRow>
      </div>

      <CustomerListEditor
        isOpen={openModal === "customer_list"}
        onClose={close}
        currentListId={attachedList?.id || null}
        onSave={swapCustomerList}
      />
      <TestingEditor
        isOpen={openModal === "testing"}
        onClose={close}
        adCount={adCount}
        onSave={updatePlan}
      />
      <RegionEditor
        isOpen={openModal === "region"}
        onClose={close}
        planData={planData}
        onSave={updatePlan}
      />
      <AudienceEditor
        isOpen={openModal === "audience"}
        onClose={close}
        advantageOn={advantageOn}
        ageMin={firstTargeting.age_min}
        ageMax={firstTargeting.age_max}
        genders={firstTargeting.genders}
        onSave={(payload) => updatePlan(buildAudienceUpdate(planData, payload))}
      />
    </div>
  );
}

// The offer (the deal) as a read-only strategy lever. The value is the plain
// buyer-facing copy; the aside carries what the deal costs — the margin it
// trims and any order-size lift — so the economics stay visible on the brief.
// Read-only by design: the user changes the offer in chat, where Blot proposes
// and recomputes it, rather than a modal that duplicates that flow.
function buildOfferSummary(offer) {
  if (!offer || !offer.description) return null;
  const econ = offer.economics || null;
  const asideParts = [];
  if (econ?.applied) {
    if (econ.base_margin_pct != null && econ.margin_pct != null && econ.margin_pct !== econ.base_margin_pct) {
      asideParts.push(`Trims margin ${Math.round(econ.base_margin_pct)}% to ${Math.round(econ.margin_pct)}%`);
    }
    if (econ.aov_delta_pct) {
      const dir = econ.aov_delta_pct > 0 ? "Lifts" : "Lowers";
      asideParts.push(`${dir} typical order about ${Math.abs(Math.round(econ.aov_delta_pct))}%`);
    }
  }
  if (offer.new_customer_only) asideParts.push("New customers only");
  return { value: offer.description, aside: asideParts.length ? asideParts.join(" · ") : null };
}

function buildTestingValue({ angleCount, adCount }) {
  const parts = [];
  if (angleCount > 0) parts.push(`${angleCount} angle${angleCount === 1 ? "" : "s"}`);
  if (adCount > 0) parts.push(`${adCount} ad${adCount === 1 ? "" : "s"}`);
  return parts.join(" · ") || null;
}

function buildDistributionLabel(perAdSet) {
  if (perAdSet.length < 2) return null;
  return perAdSet.map((s) => `${s.count} in ${roleLabel(s.role)}`).join(" · ");
}

function buildStructureLabel(adSets) {
  if (!adSets.length) return null;
  const count = adSets.length;
  const noun = count === 1 ? "ad set" : "ad sets";
  const roles = adSets.map((a) => roleLabel(a.role || a.audience_type)).filter(Boolean);
  if (!roles.length) return `${count} ${noun}`;
  return `${count} ${noun} (${roles.join(" + ")})`;
}

function pickAudienceApproach(adSets) {
  if (!adSets.length) return null;
  const onCount = adSets.filter((a) => a?.targeting?.advantage_audience).length;
  if (onCount === adSets.length) {
    return { label: "Advantage+ audience", aside: "Meta finds buyers automatically" };
  }
  if (onCount === 0) {
    return { label: "Detailed targeting", aside: "Manual interest + demo targeting" };
  }
  return { label: `Advantage+ on ${onCount} of ${adSets.length} ad sets`, aside: null };
}

function roleLabel(r) {
  if (r === "prospecting") return "cold audience";
  if (r === "retention") return "retention";
  if (r === "retargeting") return "retargeting";
  if (r === "lookalike") return "lookalike";
  if (r === "cold") return "cold audience";
  return r || null;
}
