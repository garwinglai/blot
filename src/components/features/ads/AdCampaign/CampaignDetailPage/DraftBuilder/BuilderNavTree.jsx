"use client";

import { PlusIcon, DocumentTextIcon, PencilIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { adSetNavLabel } from "@/lib/ads/plan/naming";
import { getAdSets } from "@/lib/ads/plan/adSetAccessors";
import NodeMarker from "./NodeMarker";

/**
 * The campaign as a tree: Campaign → Ad set → Ad, the way Meta structures it
 * and the way media buyers read it.
 *
 * A row per ad set and ad, so every gap shows on the thing that has it. With
 * several ad sets, some finished and some not, one "Ad sets" check would be
 * wrong for some of them.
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
      {/* Above the tree, not in it. Campaign / Ad set / Ad are Meta objects with
          fields that can be missing, so each has a completeness marker. The
          strategy is Blot's reasoning with nothing to fill in, so it gets no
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
      <button
        type="button"
        onClick={() => onSelect({ kind: "strategy" })}
        aria-current={node.kind === "strategy" ? "page" : undefined}
        className={`w-full min-w-0 mb-2.5 flex items-center gap-2 px-2.5 py-2 rounded-lg border text-left text-[13px] font-medium transition-colors dark:shadow-sm ${
          node.kind === "strategy"
            ? "border-plum/40 bg-plum/10 text-plum"
            : "border-silver bg-sand dark:bg-card text-ink hover:border-plum/40 hover:text-plum"
        }`}
      >
        <DocumentTextIcon className="w-4 h-4 shrink-0 text-plum" />
        <span className="min-w-0 flex-1 truncate">Plan</span>
      </button>

      <ul className="space-y-0.5">
        <li>
          <NodeButton
            active={node.kind === "campaign"}
            onClick={() => onSelect({ kind: "campaign" })}
            marker={<NodeMarker missing={campaignMissing} complete={campaignMissing.length === 0} loading={loading} />}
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
                editLabel={`Edit ${setLabel}`}
                onEdit={canEdit && onEdit ? () => onEdit({ kind: "adset", index: i }) : null}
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
                          generating={generatingAds.has(ad.adIndex)}
                        />
                      }
                      label={ad.name}
                      editLabel={`Edit ${ad.name}`}
                      onEdit={canEdit && onEdit ? () => onEdit({ kind: "ad", adIndex: ad.adIndex }) : null}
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

// One row. The rail is narrow and draggable, so labels truncate and the full
// name is carried by the button's own title attribute — a portal tooltip would be clipped by the
// rail's own overflow.
//
// ⚠️ The pencil is a SIBLING of the row button, not inside it: a button in a button is
// invalid and the click would also select the row. It shows on hover and on keyboard
// focus, and always on a touch screen where there is no hover. While it shows, the
// label gives up the space so the name never runs under it.
function NodeButton({ active, onClick, marker, label, tooltip, indent = 0, weight = "", fit = false, onEdit = null, editLabel = "Edit" }) {
  const pad = ["pl-2", "pl-5", "pl-8"][indent] || "pl-2";
  const room = onEdit ? "group-hover/node:pr-8 group-focus-within/node:pr-8 [@media(hover:none)]:pr-8" : "";
  return (
    <div className="group/node relative min-w-0">
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        // ⚠️ THE FULL NAME IS THE TITLE, NOT A TOOLTIP COMPONENT. The rail is
        // resizable and the names are long, so a truncated row still needs a way
        // to read the rest — but a portal tooltip firing on every row made moving
        // through the tree flicker. The browser's own title does the same job
        // quietly and costs nothing.
        title={tooltip || undefined}
        className={`w-full min-w-0 flex items-center gap-2 ${pad} pr-2 ${room} py-1.5 rounded-md text-left text-[12px] transition-colors ${
          active ? "bg-plum/10 text-plum font-medium" : `text-ink hover:bg-slate/5 ${weight}`
        }`}
      >
        {marker}
        <span className="min-w-0 flex-1 truncate" data-rail-fit={fit || undefined} data-rail-fit-room={fit && onEdit ? 24 : undefined}>{label}</span>
      </button>
      {onEdit && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={editLabel}
          aria-haspopup="dialog"
          className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex h-6 w-6 items-center justify-center rounded-md text-slate opacity-0 transition-[opacity,color,background-color] hover:bg-ink/10 hover:text-ink focus-visible:opacity-100 group-hover/node:opacity-100 group-focus-within/node:opacity-100 [@media(hover:none)]:opacity-100"
        >
          <PencilIcon className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
