"use client";

import { useMemo, useState } from "react";
import { useMetaAdSets, useMetaAds } from "@/hooks";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import { useRailWidth } from "../DraftBuilder/useRailWidth";
import RailResizeHandle from "../DraftBuilder/RailResizeHandle";
import { sendToBlot } from "../ReportTab/reportMoveParts";
import { planShapeFromLive } from "@/lib/ads/plan/fromLiveCampaign";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import SetupNavTree from "./SetupNavTree";
import SetupAddMoreModal from "./SetupAddMoreModal";
import SetupCampaignPane from "./SetupCampaignPane";
import SetupAdSetPane from "./SetupAdSetPane";
import SetupAdPane from "./SetupAdPane";
import SetupStatusBar from "./SetupStatusBar";

/**
 * Setup — the live campaign in the draft builder's own screen: the structure on the left,
 * whatever is selected on the right.
 *
 * ⚠️ IT IS THE SAME PAGE AS THE DRAFT, NOT A PAGE THAT LOOKS LIKE IT. Every pane renders the
 * settings sections the draft renders (CampaignDetailsSection, CampaignBudgetSection,
 * ConversionSection, BudgetScheduleSection, AudienceSection, DeliverySection) and the same
 * seven editors behind them. Two things differ, and only two:
 *
 *   1. THE DATA. planShapeFromLive turns Meta's camelCase shapes into the plan shape those
 *      components read, so nothing had to learn a second vocabulary. It is a read shape and
 *      never persisted.
 *   2. THE SAVE. Every field writes to Meta through /api/campaign-actions/execute, the same
 *      executor Blot's approval cards use, rather than to plan_data. Nothing here waits for
 *      a launch, which is why the line at the top of the pane says so.
 *
 * ⚠️ WHAT IS LOCKED IS META'S RULE AND IT COMES FROM ONE TABLE. lib/ads/meta/liveEditability
 * answers, per field, whether Meta will take the change and the sentence saying why not. A
 * locked row loses its chevron and reads as a record, which is the whole affordance: if it
 * has an arrow you can change it.
 *
 * ⚠️ IT READS META, NOT THE PLAN. Executed actions mirror only the budget back into plan_data
 * (planBudgetSync), so the plan drifts from the live campaign. Imported campaigns, which have
 * no plan, take the same path. Before launch the plan is the truth and this tab does not
 * render.
 */
export default function SetupTab({ campaignId, campaign, plan = null, onChanged }) {
  // Settings only — insights would be a second, slower payload rendered nowhere.
  // ⚠️ The hook returns `adsets`, lowercase; `adSets` silently yields undefined.
  const { adsets, isLoading: adSetsLoading, mutate: mutateAdSets } = useMetaAdSets({ campaignId, includeInsights: false });
  const { ads, isLoading: adsLoading, mutate: mutateAds } = useMetaAds({ campaignId, includeInsights: false });
  const { railWidth, railRef, startRailDrag } = useRailWidth(campaign?.name);
  const [node, setNode] = useState({ kind: "campaign" });
  const [addOpen, setAddOpen] = useState(false);

  const sets = useMemo(() => adsets || [], [adsets]);
  // One conversion for the whole tab, so the three panes and every editor under them read
  // the ad sets the same way.
  const planShape = useMemo(() => planShapeFromLive(campaign, sets), [campaign, sets]);
  const planAdSets = getAdSets(planShape);

  const adsByAdSet = useMemo(() => {
    const map = new Map();
    for (const ad of ads || []) {
      const key = ad.adsetId || ad.adsetName;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(ad);
    }
    return map;
  }, [ads]);

  if (adSetsLoading || adsLoading) {
    return <div className="flex items-center justify-center py-16"><LoadingSpinner /></div>;
  }

  const refresh = () => { mutateAdSets(); mutateAds(); onChanged?.(); };

  function askBlot(text) {
    setAddOpen(false);
    sendToBlot({ text, campaignId });
  }

  const adSetIndex = node.kind === "adset" ? sets.findIndex((a) => a.id === node.id) : -1;
  const selectedAdSet = adSetIndex >= 0 ? sets[adSetIndex] : null;
  const selectedAd = node.kind === "ad" ? (ads || []).find((a) => a.id === node.id) : null;
  // "Ad 3" counts down the tree, ad set by ad set, the way the draft numbers its ads.
  const treeAds = sets.flatMap((s) => adsByAdSet.get(s.id) || []);
  const selectedAdSetIndex = selectedAd ? sets.findIndex((a) => a.id === selectedAd.adsetId) : -1;

  const statusEntity = selectedAdSet
    ? { type: "adset", entity: selectedAdSet }
    : selectedAd
      ? { type: "ad", entity: selectedAd }
      : { type: "campaign", entity: campaign };

  let pane;
  if (selectedAdSet) {
    pane = (
      <SetupAdSetPane
        // Keyed so switching ad sets remounts the pane with fresh editor state, exactly as
        // the draft's PlanAdSetsTab does.
        key={selectedAdSet.id}
        adSet={selectedAdSet}
        planAdSet={planAdSets[adSetIndex]}
        campaign={campaign}
        schedule={planShape.schedule}
        index={adSetIndex}
        plan={plan}
        onGoToCampaign={() => setNode({ kind: "campaign" })}
        onChanged={refresh}
      />
    );
  } else if (selectedAd) {
    pane = (
      <SetupAdPane
        key={selectedAd.id}
        ad={selectedAd}
        ordinal={treeAds.findIndex((a) => a.id === selectedAd.id) + 1 || 1}
        adSetIndex={Math.max(selectedAdSetIndex, 0)}
        planData={planShape}
        planId={plan?.id || null}
        adSetName={sets[selectedAdSetIndex]?.name}
        adSetAdCount={(adsByAdSet.get(selectedAd.adsetId) || []).length || null}
        onReplace={() => askBlot(`I want to replace the ad "${selectedAd.name}". What should we change about it?`)}
        onChanged={refresh}
      />
    );
  } else {
    pane = (
      <SetupCampaignPane
        campaignId={campaignId}
        campaign={campaign}
        adSets={sets}
        planShape={planShape}
        onChanged={refresh}
      />
    );
  }

  return (
    <div className="h-full min-h-0 flex flex-col pt-5">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* ⚠️ `data-page-scroll` ON BOTH SCROLLERS. This tab is the reason the header's shadow
            is not wired to a single ref: the rail has to stay put while the pane beside it
            moves, so the page scrolls in two places and neither is the panel's own container.
            The attribute is how CampaignDetailContent hears them. */}
        <div ref={railRef} data-page-scroll="" className="shrink-0 min-w-0 overflow-y-auto" style={{ width: railWidth }}>
          <SetupNavTree
            campaign={campaign}
            adSets={sets}
            adsByAdSet={adsByAdSet}
            node={node}
            onSelect={setNode}
            onAddMore={() => setAddOpen(true)}
          />
        </div>

        {/* Same draggable divider as the builder. */}
        <RailResizeHandle onPointerDown={startRailDrag} />

        <div data-page-scroll="" className="relative flex-1 min-w-0 min-h-0 overflow-y-auto">
          {/* ⚠️ THE SAME INSET AND MEASURE THE BUILDER'S paneBox GIVES ITS PANES, so clicking
              between a draft and a live campaign does not move the page under the reader.
              The ad pane opts out of the measure for the same reason it does there: the ad
              form fills the pane. */}
          <div className={`@container/pane px-4 pt-4 pb-8 ${node.kind === "ad" ? "" : "max-w-2xl"}`}>
            {/* The selected node's state and its Pause/Resume, above every pane. */}
            <SetupStatusBar
              key={statusEntity.type + (statusEntity.entity?.id || "")}
              entityType={statusEntity.type}
              entity={statusEntity.entity}
              onSaved={refresh}
            />
            {pane}
          </div>
        </div>
      </div>

      <SetupAddMoreModal
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        onAsk={askBlot}
        adSetName={selectedAdSet?.name || null}
      />
    </div>
  );
}
