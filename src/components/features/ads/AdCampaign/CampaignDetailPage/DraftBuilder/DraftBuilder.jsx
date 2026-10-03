"use client";

import { useState } from "react";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { buildAddAdSet } from "@/lib/ads/plan/adSetEditTransforms";
import { broadcastPlanAdsUpdate } from "@/hooks/cohort/planAdsBroadcast";
import BuilderNavTree from "./BuilderNavTree";
import { DrawerBoundary } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import BuilderFooter from "./BuilderFooter";
import AddMoreModal from "./AddMoreModal";
import { useBuilderNode } from "./useBuilderNode";
import { useRailWidth } from "./useRailWidth";
import RailResizeHandle from "./RailResizeHandle";
import { generatingAdIndexes } from "./generatingAds";
import { useNodeEdit } from "./useNodeEdit";
import EditNodeModal from "./EditNodeModal";
import EditPausedBanner from "./EditPausedBanner";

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
/**
 * The inset every pane shares, and the measure each one needs.
 *
 * ⚠️ THE INSET IS THE SAME EVERYWHERE ON PURPOSE — panes used to bring their own
 * and the page moved under the reader on every click of the tree. The settings
 * panes now share the MEASURE too; only an ad differs, because it is a
 * full-height two-column layout that fills the pane and carries this same 16px
 * on its own columns.
 */
function paneBox(kind) {
  // ⚠️ h-full, NOT NOTHING. The ad pane's columns are h-full, and a wrapper with no height gave
  // them nothing to fill, so the pane grew to its whole form and this scroller scrolled the ad's
  // title away with it. Given the height, the form scrolls under a title that stays put.
  if (kind === "ad") return "h-full";
  // ⚠️ ONE MEASURE FOR CAMPAIGN AND AD SET, AGAIN. The ad set pane ran to 62rem
  // because its settings sat beside an estimate rail; the rail is gone and the
  // form inherited the width meant for two columns, so a select holding the word
  // "Website" became a 950px box. Same measure on both means the page does not
  // resize under the reader when they click down the tree.
  return "px-4 pt-4 pb-8 max-w-2xl";
}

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
  generatingOnly = null,
  // Docked as a column on the right of the pane, so the "generating creatives"
  // status reads the same on every node instead of each pane carrying its own
  // copy. A function gets the ads being built ({ adIndex, name, done }) and a way
  // to open one, for the panel's checklist (owner call 2026-09-29).
  status = null,
  // The campaign's monitoring agent, for the far left of the footer. Built by the caller, which
  // is the half that knows the campaign's live status — this file stays a shell.
  autoAgent = null,
}) {
  const { node, select } = useBuilderNode({ viewedStep, setViewedStep });
  const generatingAds = generatingAdIndexes(creatives, generating, generatingOnly);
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

  // The ads the build is making, named as the tree names them, each done once its creative lands.
  // Its picture rides along, so a finished row can show the ad it made.
  const assetByAd = new Map((creatives || []).map((c) => [c?.ad_index ?? 0, c?.asset_id || null]));
  const statusNode = typeof status === "function"
    ? status({
      ads: (completeness?.ads || []).slice().sort((a, b) => a.adIndex - b.adIndex)
        .map((ad) => ({ adIndex: ad.adIndex, name: ad.name, done: !generatingAds.has(ad.adIndex), assetId: assetByAd.get(ad.adIndex) || null })),
      goToAd: (adIndex) => select({ kind: "ad", adIndex }),
    })
    : status;

  const pane =
    node.kind === "adset" ? renderAdSet(node.index, { goToCampaign: () => select({ kind: "campaign" }) })
      : node.kind === "ad" ? renderAd(node.adIndex)
        : node.kind === "review" ? renderReview({ goToAd: (adIndex) => select({ kind: "ad", adIndex }) })
          : renderCampaign();

  return (
    // ⚠️ THE DRAWER BOUNDARY IS HERE, AROUND THE WHOLE BUILDER. A settings drawer
    // edits one field of the campaign being viewed, so it slides in over the
    // panel and leaves the chat beside it alive. Moving this inwards (around the
    // pane alone) would make the drawer stop at the nav tree, which reads as a
    // popover rather than a panel.
    <DrawerBoundary className="h-full min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* ⚠️ `data-page-scroll` ON BOTH SCROLLERS — the same contract SetupTab keeps. The
            sticky header above deepens its shadow when content slides under it, and it hears
            these through one capture listener rather than a ref per view. */}
        <div ref={railRef} data-page-scroll="" className="shrink-0 min-w-0 overflow-y-auto" style={{ width: railWidth }}>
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

        <div className="flex-1 min-w-0 min-h-0 flex flex-col">
          {/* Outside the scroller, so it stays put while the pane scrolls and the ad pane's
              full-height columns lose its height instead of overflowing by it. */}
          {generating && <EditPausedBanner />}
          <div data-page-scroll="" className="relative flex-1 min-w-0 min-h-0 overflow-y-auto">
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
            {/* ⚠️ ONE INSET AND ONE MEASURE FOR EVERY PANE, AND THEY LIVE HERE. Each
                pane used to bring its own and no two agreed: the plan sat 32px down in
                an 800px column, the campaign was centred in a 672px one, the ad sets
                left-aligned at 0. Clicking through the tree moved the page under the
                reader every time. A pane sets no page padding, no max width and no
                mx-auto — it fills what it is given.

                The ad pane is the one exception and takes none of it: it is a
                full-height two-column layout that fills the pane, and its own columns
                already carry this same 16px. */}
            <div className={`@container/pane ${paneBox(node.kind)}`}>{pane}</div>
          </div>
        </div>
        {/* ⚠️ THE BUILD STATUS IS A COLUMN BESIDE THE PANE, NOT A CARD OVER IT (owner call
            2026-10-01). Every floating spot it has had covered something; docked here the pane
            narrows instead. It folds itself to a thin strip. */}
        {statusNode}
      </div>

      <div className="shrink-0">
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
          autoAgent={autoAgent}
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
    </DrawerBoundary>
  );
}
