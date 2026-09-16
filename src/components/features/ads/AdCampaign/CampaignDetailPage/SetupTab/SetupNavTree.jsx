"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import SetupStatusMarker from "./SetupStatusMarker";

/**
 * The live campaign as a tree: Campaign → Ad set → Ad, with the same shape and indents as the
 * draft builder's BuilderNavTree.
 *
 * Differences from the draft twin, because this one is live:
 *   - the markers show delivery, not completeness (see SetupStatusMarker)
 *   - there is no Review node
 *   - "Add more" routes to chat. A live ad set or ad is a real Meta object that needs
 *     targeting, budget and a creative, which Blot builds in chat.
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
            fit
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
 * No hover tooltip, unlike the builder's twin. The pane beside this rail already shows the
 * selected node's full name. `aria-label` carries the untruncated name for screen readers.
 */
function NodeButton({ active, onClick, marker, label, indent = 0, weight = "", fit = false }) {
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
      <span className="min-w-0 flex-1 truncate" data-rail-fit={fit || undefined}>{label}</span>
    </button>
  );
}
