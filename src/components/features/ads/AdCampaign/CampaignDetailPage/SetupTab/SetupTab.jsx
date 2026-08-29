"use client";

import { useMemo, useState } from "react";
import { useMetaAdSets, useMetaAds } from "@/hooks";
import { LoadingSpinner } from "@/components/ui/LoadingSpinner";
import PlanContextRow from "../PlanBriefView/v5/PlanContext/PlanContextRow";
import { useRailWidth } from "../DraftBuilder/useRailWidth";
import { sendToBlot } from "../ReportTab/reportMoveParts";
import SetupNavTree from "./SetupNavTree";
import SetupCard from "./SetupCard";
import SetupBudgetModal from "./SetupBudgetModal";
import SetupAddMoreModal from "./SetupAddMoreModal";
import SetupAdPane from "./SetupAdPane";
import SetupPlacementsModal from "./SetupPlacementsModal";
import SetupStatusControl from "./SetupStatusControl";
import { campaignRows, adSetRows, budgetRow } from "./setupRows";

/**
 * Setup — the live campaign in the same shape the draft builder uses: the structure on the
 * left, whatever is selected on the right.
 *
 * ⚠️ IT READS META, NOT THE PLAN. When Blot executes an action only the BUDGET mirrors back
 * into plan_data (planBudgetSync); pausing, adding a creative and editing placements do not,
 * and ads were never in the plan at all. So the plan and the live campaign disagree the
 * moment Blot does anything but change a budget. Reading Meta means the drift cannot happen
 * here rather than having to be reconciled, and an imported campaign — which never had a
 * plan — comes through the identical path as one Blot built. Before launch is the other half
 * of the rule: nothing is real yet, the plan is the truth, and this tab does not render.
 *
 * ⚠️ IT DELIBERATELY REUSES THE BUILDER'S PARTS — the same tree geometry, the same draggable
 * rail (and the same stored width, so resizing one does not surprise you in the other), the
 * same card, the same PlanContextRow, the same modal shell. An owner who built a campaign
 * already learned this arrangement is something you change; a second arrangement here would
 * have to teach that again.
 *
 * Which rows carry a pencil is the honest part: only the ones with a proven Meta writer
 * behind them. A row that opens nothing must not look like a row that does.
 */
export default function SetupTab({ campaignId, campaign, onChanged }) {
  // Settings only — insights would be a second, slower payload rendered nowhere.
  // ⚠️ The hook returns `adsets`, lowercase; `adSets` silently yields undefined.
  const { adsets, isLoading: adSetsLoading, mutate: mutateAdSets } = useMetaAdSets({ campaignId, includeInsights: false });
  const { ads, isLoading: adsLoading, mutate: mutateAds } = useMetaAds({ campaignId, includeInsights: false });
  const { railWidth, startRailDrag } = useRailWidth();
  const [node, setNode] = useState({ kind: "campaign" });
  const [budgetTarget, setBudgetTarget] = useState(null);
  const [addOpen, setAddOpen] = useState(false);
  const [placementsFor, setPlacementsFor] = useState(null);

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

  const sets = adsets || [];
  // Where the budget LIVES decides which card gets the editable row. Under Advantage+
  // campaign budget Meta splits it, and scaling an ad set is a silent no-op.
  const campaignOwnsBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);
  const selectedAdSet = node.kind === "adset" ? sets.find((a) => a.id === node.id) : null;
  const selectedAd = node.kind === "ad" ? (ads || []).find((a) => a.id === node.id) : null;

  // `edits` puts a pencil on a row; `actions` puts a control there instead (PlanContextRow's
  // `action` replaces the pencil), which is what Pause/Resume wants — it is a verb, not a form.
  const rows = (list, edits, actions) =>
    list.map((r) => (
      <PlanContextRow
        key={r.label}
        label={r.label}
        info={r.info}
        onEdit={edits?.[r.label] || null}
        action={actions?.[r.label] || null}
      >
        <span className="text-ink">{r.value}</span>
      </PlanContextRow>
    ));

  const refresh = () => { mutateAdSets(); mutateAds(); onChanged?.(); };

  const openBudget = (entityType, entityId, entity) => () =>
    setBudgetTarget({
      entityType,
      entityId,
      currentCents: entity.dailyBudget || entity.lifetimeBudget,
      isDaily: !!entity.dailyBudget,
    });

  function askBlot(text) {
    setAddOpen(false);
    sendToBlot({ text, campaignId });
  }

  let pane;
  if (node.kind === "adset" && selectedAdSet) {
    const editable = !!budgetRow(selectedAdSet).value && !campaignOwnsBudget;
    pane = (
      <SetupCard kind="Ad set" title={selectedAdSet.name}>
        {rows(
          adSetRows(selectedAdSet),
          {
            ...(editable ? { Budget: openBudget("adset", selectedAdSet.id, selectedAdSet) } : {}),
            Placements: () => setPlacementsFor(selectedAdSet),
          },
          { Status: <SetupStatusControl entityType="adset" entityId={selectedAdSet.id} entity={selectedAdSet} onSaved={refresh} /> },
        )}
      </SetupCard>
    );
  } else if (node.kind === "ad" && selectedAd) {
    // The ad pane renders the real placement preview beside its settings, the way the
    // draft's ad step does — an ad is the one node you cannot judge from a list of fields.
    pane = (
      <SetupAdPane
        ad={selectedAd}
        adSetName={sets.find((a) => a.id === selectedAd.adsetId)?.name}
        statusControl={<SetupStatusControl entityType="ad" entityId={selectedAd.id} entity={selectedAd} onSaved={refresh} />}
        onReplace={() => askBlot(`I want to replace the ad "${selectedAd.name}". What should we change about it?`)}
      />
    );
  } else {
    pane = (
      <SetupCard kind="Campaign" title={campaign?.name || "Campaign"}>
        {rows(
          campaignRows(campaign, sets),
          campaignOwnsBudget ? { Budget: openBudget("campaign", campaignId, campaign) } : null,
          { Status: <SetupStatusControl entityType="campaign" entityId={campaignId} entity={campaign} onSaved={refresh} /> },
        )}
      </SetupCard>
    );
  }

  return (
    <div className="h-full min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <div className="shrink-0 min-w-0 overflow-y-auto" style={{ width: railWidth }}>
          <SetupNavTree
            campaign={campaign}
            adSets={sets}
            adsByAdSet={adsByAdSet}
            node={node}
            onSelect={setNode}
            onAddMore={() => setAddOpen(true)}
          />
        </div>

        {/* Same draggable divider as the builder — wide hit area, thin line that lights up. */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize campaign structure"
          onPointerDown={startRailDrag}
          className="group/resize shrink-0 w-3 cursor-col-resize flex justify-center touch-none select-none"
        >
          <div className="w-px bg-slate/15 group-hover/resize:bg-plum/40 transition-colors" />
        </div>

        <div className="relative flex-1 min-w-0 min-h-0 overflow-y-auto">
          <div className="px-1 pb-8 space-y-3">
            <p className="text-[12px] leading-relaxed text-slate">
              How this campaign is set up on Meta, live. Changes Blot makes show up here too.
            </p>
            {pane}
          </div>
        </div>
      </div>

      <SetupBudgetModal
        isOpen={!!budgetTarget}
        onClose={() => setBudgetTarget(null)}
        {...(budgetTarget || { entityType: "campaign", entityId: null, currentCents: 0, isDaily: true })}
        onSaved={() => { setBudgetTarget(null); refresh(); }}
      />
      <SetupPlacementsModal
        isOpen={!!placementsFor}
        adSet={placementsFor}
        onClose={() => setPlacementsFor(null)}
        onSaved={() => { setPlacementsFor(null); refresh(); }}
      />
      <SetupAddMoreModal
        isOpen={addOpen}
        onClose={() => setAddOpen(false)}
        onAsk={askBlot}
        adSetName={selectedAdSet?.name || null}
      />
    </div>
  );
}
