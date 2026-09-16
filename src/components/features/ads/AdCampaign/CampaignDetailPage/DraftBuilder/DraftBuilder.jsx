"use client";

import { useState } from "react";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { buildAddAdSet } from "@/lib/ads/plan/adSetEditTransforms";
import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";
import BuilderNavTree from "./BuilderNavTree";
import BuilderFooter from "./BuilderFooter";
import AddMoreModal from "./AddMoreModal";
import { useBuilderNode } from "./useBuilderNode";
import { useRailWidth } from "./useRailWidth";
import RailResizeHandle from "./RailResizeHandle";
import { generatingAdIndexes } from "./generatingAds";
import { useNodeEdit } from "./useNodeEdit";
import EditNodeModal from "./EditNodeModal";

/**
 * A draft campaign as one screen: the structure on the left, whatever is
 * selected on the right, one action at the bottom.
 *
 * Building a campaign is not linear, and half the work lives at the ad-set and ad
 * level, so completeness is shown per node in the tree. One "Ad sets" check
 * cannot describe three ad sets where the second is missing a region.
 *
 * Both kinds of draft render here. A Blot-built one arrives with every node
 * already ticked.
 */
export default function DraftBuilder({
  plan,
  // The campaign row this draft belongs to, and what renaming or deleting it does.
  campaignId = null,
  onRenameCampaign = null,
  onCampaignDeleted = null,
  planData,
  creatives,
  completeness,
  loading = false,
  isEditable = true,
  viewedStep,
  setViewedStep,
  // The four panes, supplied by the caller so this file stays a shell and the
  // panes keep their own data loading.
  renderCampaign,
  renderAdSet,
  renderAd,
  renderReview,
  // The Campaign Plan — Blot's reasoning, above the tree rather than in it.
  renderStrategy,
  // Footer wiring, all of it the existing launch machinery.
  onLaunch,
  onViewCampaign,
  isLaunched = false,
  launchBlocked = false,
  busy = false,
  // Blot is writing into this draft right now (fill_campaign_draft). The panes
  // dim rather than unmount, so the owner watches their own form fill in.
  filling = false,
  // The creative batch is building. Each ad it still owes spins in the tree.
  generating = false,
  // Rendered flush above the footer, anchored to it, so the "generating
  // creatives" card reads the same on every node instead of each pane carrying
  // its own copy.
  banner = null,
}) {
  const { node, select } = useBuilderNode({ viewedStep, setViewedStep });
  const generatingAds = generatingAdIndexes(creatives, generating);
  const { railWidth, railRef, startRailDrag } = useRailWidth(planData?.campaign_name);
  const [addOpen, setAddOpen] = useState(false);
  const nodeEdit = useNodeEdit({
    planId: plan?.id, planData, creatives, completeness, node, select, campaignId, onRenameCampaign, onCampaignDeleted,
  });
  const [adding, setAdding] = useState(false);
  const [addError, setAddError] = useState(null);

  const missingCount =
    (completeness?.campaign?.missing?.length || 0)
    + (completeness?.adSets || []).reduce((n, a) => n + a.missing.length, 0)
    + (completeness?.ads || []).reduce((n, a) => n + a.missing.length, 0);

  async function patchPlan(partial) {
    const res = await fetch(`/api/plans/${plan.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_data: partial }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data?.plan) throw new Error(data?.error || `Save failed (${res.status})`);
    broadcastPlanAdsUpdate(plan.id, { plan: data.plan });
    return data;
  }

  async function handleAddAdSet() {
    setAdding(true);
    setAddError(null);
    try {
      const nextIndex = (completeness?.adSets?.length || 0);
      await patchPlan(buildAddAdSet(planData));
      setAddOpen(false);
      select({ kind: "adset", index: nextIndex });
    } catch (err) {
      setAddError(err?.message || "Couldn't add the ad set. Try again.");
    } finally {
      setAdding(false);
    }
  }

  async function handleAddAd(adSetIndex) {
    setAdding(true);
    setAddError(null);
    try {
      // Same route as the Creatives tab's "Add ad": it creates the box, moves
      // the plan's ad count with it, and records the change in the chat's edit
      // ledger, so Blot re-checks the budget split.
      const res = await fetch(`/api/plans/${plan.id}/ads`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ad_set_index: adSetIndex }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Couldn't add the ad (${res.status})`);
      broadcastPlanAdsUpdate(plan.id, data);
      setAddOpen(false);
      const added = (data.draft?.creatives || []).reduce(
        (max, c) => Math.max(max, c.ad_index ?? 0), 0,
      );
      select({ kind: "ad", adIndex: added });
    } catch (err) {
      setAddError(err?.message || "Couldn't add the ad. Try again.");
    } finally {
      setAdding(false);
    }
  }

  const pane =
    node.kind === "adset" ? renderAdSet(node.index)
      : node.kind === "ad" ? renderAd(node.adIndex)
        : node.kind === "review" ? renderReview({ goToAd: (adIndex) => select({ kind: "ad", adIndex }) })
          : node.kind === "strategy" ? renderStrategy?.()
            : renderCampaign();

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div ref={railRef} className="shrink-0 min-w-0 overflow-y-auto" style={{ width: railWidth }}>
          <BuilderNavTree
            planData={planData}
            creatives={creatives}
            completeness={completeness}
            generatingAds={generatingAds}
            node={node}
            onSelect={select}
            onAddMore={() => setAddOpen(true)}
            onEdit={nodeEdit.open}
            canEdit={isEditable}
            loading={loading}
          />
        </div>
        {/* Draggable divider. touch-none so a touch drag resizes instead of scrolling the pane. */}
        <RailResizeHandle onPointerDown={startRailDrag} />

        <div className="relative flex-1 min-w-0 min-h-0 overflow-y-auto">
          {filling && (
            // Blot is writing. Dim rather than replace — the owner should see
            // their own fields being filled in, not a screen that went away.
            <div className="absolute inset-0 z-20 flex items-start justify-center pt-24 bg-paper/70 backdrop-blur-[1px]">
              <div className="flex items-center gap-2.5 rounded-lg border border-plum/25 bg-paper px-4 py-2.5 shadow-sm">
                <LoadingSpinner size="sm" />
                <span className="text-[13px] text-ink">Blot is filling this in…</span>
              </div>
            </div>
          )}
          <div className="px-1 pb-8">{pane}</div>
        </div>
      </div>

      {/* relative so the banner can anchor to the top edge of the footer
          (bottom-full) whatever height the footer renders at. */}
      <div className="relative shrink-0">
        {banner}
        <BuilderFooter
          onReview={() => select({ kind: "review" })}
          onLaunch={onLaunch}
          onViewCampaign={onViewCampaign}
          isLaunched={isLaunched}
          onReviewNode={node.kind === "review"}
          ready={!!completeness?.ok}
          launchBlocked={launchBlocked}
          missingCount={missingCount}
          busy={busy}
          loading={loading}
        />
      </div>

      <AddMoreModal
        isOpen={addOpen}
        planData={planData}
        onCancel={() => { setAddOpen(false); setAddError(null); }}
        onAddAdSet={handleAddAdSet}
        onAddAd={handleAddAd}
        busy={adding}
        error={addError}
      />
      <EditNodeModal edit={nodeEdit} />
    </div>
  );
}
