"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { TreeRow, TreeEmptyRow, GUIDE_X } from "../DraftBuilder/TreeRow";
import SetupStatusMarker from "./SetupStatusMarker";

/**
 * The live campaign as a tree: Campaign → Ad set → Ad, drawn with the draft builder's own
 * rows (TreeRow) so a campaign keeps its shape when it launches — same guide lines, indents,
 * highlight and full-name title.
 *
 * Differences from the draft twin, because this one is live:
 *   - the markers show delivery, not completeness (see SetupStatusMarker)
 *   - no pencil: renaming happens in the pane's header, and moving or deleting a live
 *     ad is a Meta change Blot routes through chat
 *   - "Add" routes to chat. A live ad set or ad is a real Meta object that needs
 *     targeting, budget and a creative, which Blot builds in chat.
 */
export default function SetupNavTree({ campaign, adSets = [], adsByAdSet, node, onSelect, onAddMore, railBusy = false }) {
  return (
    <nav className="self-start sticky top-0 py-1 w-full min-w-0" aria-label="Campaign structure">
      <ul className="space-y-0.5">
        <li>
          <TreeRow
            active={node.kind === "campaign"}
            onClick={() => onSelect({ kind: "campaign" })}
            marker={<SetupStatusMarker status={campaign?.effectiveStatus || campaign?.status} />}
            descend={adSets.length ? GUIDE_X[1] : null}
            label={campaign?.name || "Campaign"}
            tooltip={campaign?.name || "Campaign"}
            weight="font-medium"
            fit
          />
        </li>

        {adSets.map((adSet, i) => {
          const ads = adsByAdSet.get(adSet.id) || [];
          const lastSet = i === adSets.length - 1;
          const through = lastSet ? [] : [GUIDE_X[1]];
          return (
            <li key={adSet.id}>
              <TreeRow
                indent={1}
                isLast={lastSet}
                active={node.kind === "adset" && node.id === adSet.id}
                onClick={() => onSelect({ kind: "adset", id: adSet.id, index: i })}
                marker={<SetupStatusMarker status={adSet.effectiveStatus || adSet.status} />}
                descend={GUIDE_X[2]}
                label={adSet.name}
                tooltip={adSet.name}
              />
              <ul className="space-y-0.5">
                {ads.length === 0 && <TreeEmptyRow through={through}>No ads yet</TreeEmptyRow>}
                {ads.map((ad, j) => (
                  <li key={ad.id}>
                    <TreeRow
                      indent={2}
                      isLast={j === ads.length - 1}
                      through={through}
                      active={node.kind === "ad" && node.id === ad.id}
                      onClick={() => onSelect({ kind: "ad", id: ad.id, adSetId: adSet.id })}
                      marker={<SetupStatusMarker status={ad.effectiveStatus || ad.status} />}
                      label={ad.name}
                      tooltip={`${ad.name} · ${adSet.name}`}
                    />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>

      <Button variant="outline-plum" size="xs" icon={PlusIcon} fullWidth onClick={onAddMore} disabled={railBusy} className="mt-3">
        Add
      </Button>
    </nav>
  );
}
