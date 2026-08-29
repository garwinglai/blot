"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import SetupStatusMarker from "./SetupStatusMarker";

/**
 * The live campaign as a tree: Campaign → Ad set → Ad — the same shape, indents and
 * interactions as the draft builder's BuilderNavTree, because it is the same campaign at a
 * later moment in its life and should not have to be re-learned.
 *
 * Two deliberate differences from the draft twin, both because this one is REAL:
 *   - the markers show delivery, not completeness (see SetupStatusMarker)
 *   - there is no Review node; nothing here is waiting to be launched
 *
 * ⚠️ "Add more" ROUTES TO CHAT RATHER THAN CREATING ANYTHING. On a draft it PATCHes
 * plan_data and an empty box appears. On a live campaign a new ad set is a real Meta
 * object needing targeting, budget and at least one ad, and a new ad needs a creative that
 * does not exist yet — Blot has the tools for that conversation and this rail does not.
 * A button that opened an empty box here would be lying about what it can finish.
 */
export default function SetupNavTree({ campaign, adSets = [], adsByAdSet, node, onSelect, onAddMore, railBusy = false }) {
  return (
    <nav className="self-start sticky top-0 py-1 w-full min-w-0" aria-label="Campaign structure">
      <ul className="space-y-0.5">
        <li>
          <NodeButton
            active={node.kind === "campaign"}
            onClick={() => onSelect({ kind: "campaign" })}
            marker={<SetupStatusMarker status={campaign?.effectiveStatus || campaign?.status} />}
            label={campaign?.name || "Campaign"}
            weight="font-medium"
          />
        </li>

        {adSets.map((adSet, i) => {
          const ads = adsByAdSet.get(adSet.id) || [];
          return (
            <li key={adSet.id}>
              <NodeButton
                indent={1}
                active={node.kind === "adset" && node.id === adSet.id}
                onClick={() => onSelect({ kind: "adset", id: adSet.id, index: i })}
                marker={<SetupStatusMarker status={adSet.effectiveStatus || adSet.status} />}
                label={adSet.name}
              />
              <ul className="space-y-0.5">
                {ads.length === 0 && (
                  <li className="pl-11 pr-2 py-1.5 text-[11px] text-slate italic">No ads</li>
                )}
                {ads.map((ad) => (
                  <li key={ad.id}>
                    <NodeButton
                      indent={2}
                      active={node.kind === "ad" && node.id === ad.id}
                      onClick={() => onSelect({ kind: "ad", id: ad.id, adSetId: adSet.id })}
                      marker={<SetupStatusMarker status={ad.effectiveStatus || ad.status} />}
                      label={ad.name}
                    />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={onAddMore}
        disabled={railBusy}
        className="mt-2 w-full inline-flex items-center gap-1.5 px-2 py-1.5 rounded-md text-[12px] text-slate hover:text-plum hover:bg-plum/5 transition-colors disabled:opacity-50"
      >
        <PlusIcon className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">Add more</span>
      </button>
    </nav>
  );
}

/**
 * One row. Identical geometry to the builder's NodeButton so the two trees line up.
 *
 * ⚠️ NO HOVER TOOLTIP, DELIBERATELY. The builder's twin wraps each row in one so a
 * truncated name can still be read, but every row having a popup makes moving down the
 * tree feel like walking through cobwebs — and unlike the builder, this rail is next to a
 * pane that already shows the selected thing's full name in its card header. The name is
 * one click away instead of one hover, and the rail is draggable when several are long.
 * `aria-label` carries the untruncated name so a screen reader is not the thing that pays.
 */
function NodeButton({ active, onClick, marker, label, indent = 0, weight = "" }) {
  const pad = ["pl-2", "pl-5", "pl-8"][indent] || "pl-2";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      aria-label={typeof label === "string" ? label : undefined}
      className={`w-full min-w-0 flex items-center gap-2 ${pad} pr-2 py-1.5 rounded-md text-left text-[12px] transition-colors ${
        active ? "bg-plum/10 text-plum font-medium" : `text-ink hover:bg-slate/5 ${weight}`
      }`}
    >
      {marker}
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}
