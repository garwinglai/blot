"use client";

import { PlusIcon, DocumentTextIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import NodeMarker from "./NodeMarker";

/**
 * The campaign as a tree: Campaign → Ad set → Ad, the way Meta structures it
 * and the way media buyers read it.
 *
 * ⚠️ IT REPLACED A FOUR-DOT FOOTER, and the reason is what a hand-built
 * campaign needs that a Blot-built one did not. The footer could say "Ad sets ✓"
 * because there was one row for all of them; with several ad sets, some finished
 * and some not, a single dot has to pick one answer and it is wrong for the
 * others. A tree has a row per thing, so every gap has somewhere to live.
 *
 * Selection is by node, and every node maps onto the URL params the app already
 * used (`?step=`, `?adset=`, `?ad=`) so existing deep links and the chat's
 * active-ad scoping keep working untouched.
 */
export default function BuilderNavTree({
  planData,
  creatives = [],
  completeness,
  node,
  onSelect,
  onAddMore,
  canEdit = true,
  loading = false,
}) {
  const adSets = getAdSets(planData);
  const adsBySet = new Map();
  for (const ad of completeness?.ads || []) {
    if (!adsBySet.has(ad.adSetIndex)) adsBySet.set(ad.adSetIndex, []);
    adsBySet.get(ad.adSetIndex).push(ad);
  }

  const campaignMissing = completeness?.campaign?.missing || [];
  // The review node is ready when everything under it is — it has nothing of
  // its own to fill in, so it mirrors the tree rather than inventing a state.
  const allReady = !!completeness?.ok;

  return (
    <nav className="self-start sticky top-0 py-1 w-full min-w-0" aria-label="Campaign structure">
      {/* ⚠️ ABOVE THE TREE AND DELIBERATELY NOT OF IT. Campaign / Ad set / Ad are
          Meta's own objects, each with a completeness marker because each is a form
          with fields that can be missing. The plan is Blot's reasoning about them —
          nothing to fill in, so no marker, and a rule under it rather than a fourth
          indent level. Given a dot it would read as a fifth thing to complete. */}
      <button
        type="button"
        onClick={() => onSelect({ kind: "strategy" })}
        aria-current={node.kind === "strategy" ? "page" : undefined}
        className={`w-full min-w-0 flex items-center gap-2 px-2 py-1.5 rounded-md text-left text-[12px] transition-colors ${
          node.kind === "strategy"
            ? "bg-plum/10 text-plum font-medium"
            : "text-slate hover:text-plum hover:bg-plum/5"
        }`}
      >
        <DocumentTextIcon className="w-3.5 h-3.5 shrink-0" />
        <span className="min-w-0 flex-1 truncate">Campaign strategy</span>
      </button>
      <div className="my-2 mx-2 border-t border-slate/15" />

      <ul className="space-y-0.5">
        <li>
          <NodeButton
            active={node.kind === "campaign"}
            onClick={() => onSelect({ kind: "campaign" })}
            marker={<NodeMarker missing={campaignMissing} complete={campaignMissing.length === 0} loading={loading} />}
            label={planData?.campaign_name || "Campaign"}
            tooltip={planData?.campaign_name || "Campaign"}
            weight="font-medium"
          />
        </li>

        {adSets.map((adSet, i) => {
          const setState = completeness?.adSets?.[i];
          const setLabel = adSetNavLabel(adSet, i, { planData });
          const ads = (adsBySet.get(i) || []).sort((a, b) => a.adIndex - b.adIndex);
          return (
            <li key={adSet.ad_set_id_local ?? i}>
              <NodeButton
                indent={1}
                active={node.kind === "adset" && node.index === i}
                onClick={() => onSelect({ kind: "adset", index: i })}
                marker={
                  <NodeMarker
                    missing={setState?.missing || []}
                    complete={(setState?.missing || []).length === 0}
                    loading={loading}
                  />
                }
                label={setLabel}
                tooltip={setLabel}
              />
              <ul className="space-y-0.5">
                {ads.length === 0 && (
                  // A set with no ads at all. The marker on the set above already
                  // says it is missing one; this just shows where it would go.
                  <li className="pl-11 pr-2 py-1.5 text-[11px] text-slate italic">No ads yet</li>
                )}
                {ads.map((ad) => (
                  <li key={ad.adIndex}>
                    <NodeButton
                      indent={2}
                      active={node.kind === "ad" && node.adIndex === ad.adIndex}
                      onClick={() => onSelect({ kind: "ad", adIndex: ad.adIndex })}
                      marker={
                        <NodeMarker
                          missing={ad.missing}
                          complete={ad.missing.length === 0}
                          loading={loading}
                        />
                      }
                      label={ad.name}
                      tooltip={
                        <span className="block text-left">
                          <span className="block font-semibold">{ad.name}</span>
                          <span className="block text-paper/70">{setLabel}</span>
                        </span>
                      }
                    />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}

        <li className="pt-1">
          <NodeButton
            active={node.kind === "review"}
            onClick={() => onSelect({ kind: "review" })}
            marker={<NodeMarker complete={allReady} loading={loading} />}
            label="Review"
            tooltip="The last read before anything is created on Meta"
            weight="font-medium"
          />
        </li>
      </ul>

      {canEdit && (
        <button
          type="button"
          onClick={onAddMore}
          className="mt-2 w-full inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[12px] text-slate hover:text-plum hover:bg-plum/5 transition-colors"
        >
          <PlusIcon className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">Add more</span>
        </button>
      )}
    </nav>
  );
}

// One row. The rail is narrow and draggable, so labels truncate and the full
// name lives in a portal Tooltip — a nested CSS tooltip would be clipped by the
// rail's own overflow.
function NodeButton({ active, onClick, marker, label, tooltip, indent = 0, weight = "" }) {
  const pad = ["pl-2", "pl-5", "pl-8"][indent] || "pl-2";
  return (
    <Tooltip label={tooltip} className="w-full min-w-0">
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        className={`w-full min-w-0 flex items-center gap-2 ${pad} pr-2 py-1.5 rounded-md text-left text-[12px] transition-colors ${
          active ? "bg-plum/10 text-plum font-medium" : `text-ink hover:bg-slate/5 ${weight}`
        }`}
      >
        {marker}
        <span className="min-w-0 flex-1 truncate">{label}</span>
      </button>
    </Tooltip>
  );
}
