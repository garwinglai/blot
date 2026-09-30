"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import NodeMarker from "./NodeMarker";
import { TreeRow as NodeButton, TreeEmptyRow, GUIDE_X } from "./TreeRow";

/**
 * The campaign as a tree: Campaign → Ad set → Ad, the way Meta structures it
 * and the way media buyers read it.
 *
 * A row per ad set and ad, so every gap shows on the thing that has it. With
 * several ad sets, some finished and some not, one "Ad sets" marker would be
 * wrong for some of them. A finished row is unmarked (see NodeMarker), so the
 * rail is names until something needs doing.
 *
 * Selection is by node, and every node maps onto the shared URL params
 * (`?step=`, `?adset=`, `?ad=`) so deep links and the chat's active-ad scoping
 * keep working.
 *
 * Review is not a row. It is where the footer's one button goes, so it is
 * reached the same way from every node, and `?step=launch` still opens it.
 *
 * Editing lives on the row it changes: hover the campaign, an ad set or an ad and a
 * pencil appears at its right edge. It opens one dialog to rename it, move an ad to
 * another ad set, or delete it.
 */
export default function BuilderNavTree({
  planData,
  creatives = [],
  completeness,
  // ad_index values the running creative batch still owes (generatingAds.js).
  generatingAds = new Set(),
  node,
  onSelect,
  onAddMore,
  // ({ kind: "campaign" } | { kind: "adset", index } | { kind: "ad", adIndex }) => void
  onEdit = null,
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

  return (
    <nav className="self-start sticky top-0 py-1 w-full min-w-0" aria-label="Campaign structure">
      {/* ⚠️ THE PLAN BUTTON THAT SAT HERE IS GONE. It opened a page restating what the
          campaign, ad sets and ads already show, one level of abstraction above them.
          Owner's call, 2026-09-23: the draft is the Meta tree, and the tree is enough.
          What follows is the note it used to carry, kept because the markers below still
          work the way it describes.

          Campaign / Ad set / Ad are Meta objects with
          fields that can be missing, so each has a completeness marker. The
          strategy was Blot's reasoning with nothing to fill in, so it got no
          marker.

          It is also the first thing to read, and as a flat row one shade quieter
          than the tree it was the last thing the eye found. So it is the one
          thing in the rail that sits on its own surface. A surface, not a filled
          button — the only filled control in this rail is the Add button at the
          bottom, and two of those would read as a pair of actions. Its own edge
          is the separation the divider used to draw, so the divider is gone.

          ⚠️ IN LIGHT IT GOES DOWN A TIER, NOT UP. `card` is near-white by design
          (the ramp tapers its chroma, so warmth lives in the frame and never
          under content) and a small near-white chip on the warm `paper` panel
          punched out as a hole — the same failure white creative tiles caused
          during the light repaint. `sand` is the frame's own warm tone, one step
          the other way: a distinct material with no brightness. Dark keeps
          `card`, where a lifted surface is what separates it from the panel. */}

      <ul className="space-y-0.5">
        <li>
          <NodeButton
            active={node.kind === "campaign"}
            onClick={() => onSelect({ kind: "campaign" })}
            marker={<NodeMarker missing={campaignMissing} loading={loading} />}
            descend={adSets.length ? GUIDE_X[1] : null}
            label={planData?.campaign_name || "Campaign"}
            tooltip={planData?.campaign_name || "Campaign"}
            weight="font-medium"
            fit
            editLabel="Edit campaign"
            onEdit={canEdit && onEdit ? () => onEdit({ kind: "campaign" }) : null}
          />
        </li>

        {adSets.map((adSet, i) => {
          const setState = completeness?.adSets?.[i];
          const setLabel = adSetNavLabel(adSet, i, { planData });
          const ads = (adsBySet.get(i) || []).sort((a, b) => a.adIndex - b.adIndex);
          // The ad set's own line closes on the last one; its ads keep it running
          // past them only while there is another ad set below to run to.
          const lastSet = i === adSets.length - 1;
          const through = lastSet ? [] : [GUIDE_X[1]];
          return (
            <li key={adSet.ad_set_id_local ?? i}>
              <NodeButton
                indent={1}
                isLast={lastSet}
                active={node.kind === "adset" && node.index === i}
                onClick={() => onSelect({ kind: "adset", index: i })}
                marker={
                  <NodeMarker missing={setState?.missing || []} loading={loading} />
                }
                descend={GUIDE_X[2]}
                label={setLabel}
                tooltip={setLabel}
                editLabel={`Edit ${setLabel}`}
                onEdit={canEdit && onEdit ? () => onEdit({ kind: "adset", index: i }) : null}
              />
              <ul className="space-y-0.5">
                {ads.length === 0 && (
                  // A set with no ads at all. The marker on the set above already
                  // says it is missing one; this just shows where it would go —
                  // on the tree, at the indent an ad would take.
                  <TreeEmptyRow through={through}>No ads yet</TreeEmptyRow>
                )}
                {ads.map((ad, j) => (
                  <li key={ad.adIndex}>
                    <NodeButton
                      indent={2}
                      isLast={j === ads.length - 1}
                      through={through}
                      active={node.kind === "ad" && node.adIndex === ad.adIndex}
                      onClick={() => onSelect({ kind: "ad", adIndex: ad.adIndex })}
                      marker={
                        <NodeMarker
                          missing={ad.missing}
                          loading={loading}
                          generating={generatingAds.has(ad.adIndex)}
                        />
                      }
                      label={ad.name}
                      editLabel={`Edit ${ad.name}`}
                      onEdit={canEdit && onEdit ? () => onEdit({ kind: "ad", adIndex: ad.adIndex }) : null}
                      // ⚠️ A STRING, NEVER A NODE. This is the browser's own
                      // `title`, so the two-line JSX that used to live here
                      // rendered as the literal text [object Object] on hover of
                      // every ad row — left over from the portal tooltip this
                      // replaced.
                      tooltip={`${ad.name} · ${setLabel}`}
                    />
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>

      {/* A button, not a row: it adds to the tree rather than being part of it.
          Full width, so its edges line up with the row highlights above. */}
      {canEdit && (
        <Button variant="outline-plum" size="xs" icon={PlusIcon} fullWidth onClick={onAddMore} className="mt-3">
          Add
        </Button>
      )}
    </nav>
  );
}
