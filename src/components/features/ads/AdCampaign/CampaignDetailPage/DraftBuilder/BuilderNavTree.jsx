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
                  <li
                    className="relative pr-2 py-1.5 text-[11px] text-slate italic"
                    style={{ paddingLeft: ROW_PAD[2] + PILL_PAD }}
                  >
                    <TreeGuides depth={2} isLast through={through} />
                    No ads yet
                  </li>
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

/**
 * The ├ and └ that make the rail read as a tree rather than as indented text.
 *
 * ⚠️ EACH LEVEL'S LINE RUNS UNDER ITS PARENT'S FIRST CHARACTER. The campaign's
 * label starts at x=8, so the ad sets hang from x=8; an ad set's starts at x=20,
 * so its ads hang from x=20. Nothing is nudged by eye.
 *
 * ⚠️ THE MARKER IS ON THE RIGHT, WHICH IS WHAT MAKES THAT POSSIBLE. It used to
 * lead the row, so every row carried an empty 16px slot before its name: the
 * campaign sat indented from the rail's edge with nothing in front of it, and
 * the children's lines hung off that phantom column instead of off the text.
 * Structure on the left, status on the right, and a ready row reserves no space
 * it does not use.
 *
 * ⚠️ THE LAST CHILD STOPS HALFWAY. A line that runs past the last row implies
 * another row below it, which is the one thing a tree's lines exist to say.
 * `through` carries the ancestors that still have rows further down, so an ad
 * under a middle ad set keeps that ad set's line running past it.
 *
 * ⚠️ THE PARENT CARRIES THE TOP OF THE LINE (`descend`), or the tree is a set of
 * floating elbows. Children can only draw from their own top edge, which leaves
 * the parent row's lower half blank and the first child looking unattached to
 * anything. The descender starts just below the parent's marker, the way a file
 * tree hangs its line off the node above.
 *
 * Drawn in hairline: structure the eye can follow while scanning names, not a
 * thing to look at. Geometry is inline because it is arithmetic, not style.
 */
/**
 * ⚠️ ONE SET OF NUMBERS, DERIVED, NOT THREE SETS TYPED IN. A row's pill starts at
 * ROW_PAD and its TEXT starts PILL_PAD further in, so a guide aligned to ROW_PAD
 * lands 6px left of the first character and the elbow stops 10px short of the
 * name — which is exactly how the first version looked wrong. The line hangs
 * from the parent's text; the elbow runs to the child's pill, so it touches the
 * highlight instead of pointing at it.
 */
const ROW_PAD = [8, 24, 40];   // where a row's pill begins, per depth
const PILL_PAD = 6;            // px-1.5 inside the pill, before the first character
const GUIDE_X = [null, ROW_PAD[0] + PILL_PAD, ROW_PAD[1] + PILL_PAD];
const STUB = ROW_PAD[1] - GUIDE_X[1];
// How far below a row's middle its children's line begins: clear of the pill,
// so the line hangs BENEATH the name rather than out of it.
const HANG_GAP = 10;

const GUIDE_LINE = "pointer-events-none absolute w-px bg-hairline";

/**
 * The segment a row hangs below itself for the children that follow it.
 *
 * ⚠️ IT STARTS BELOW THE PILL, NOT AT THE ROW'S MIDDLE. Begun at 50% the line
 * came out of the middle of the name — touching the descenders of a "y" or a
 * "]" — which reads as a glitch rather than as structure. HANG_GAP clears the
 * text and its pill first.
 */
function TreeDescender({ x }) {
  if (x == null) return null;
  return (
    <span aria-hidden className={GUIDE_LINE} style={{ left: x, top: `calc(50% + ${HANG_GAP}px)`, bottom: -2 }} />
  );
}

function TreeGuides({ depth, isLast, through = [] }) {
  if (!depth) return null;
  const x = GUIDE_X[depth];
  const line = GUIDE_LINE;
  return (
    <>
      {through.map((ancestorX) => (
        <span key={ancestorX} aria-hidden className={line} style={{ left: ancestorX, top: -2, bottom: -2 }} />
      ))}
      <span
        aria-hidden
        className={line}
        style={isLast ? { left: x, top: -2, height: "calc(50% + 2px)" } : { left: x, top: -2, bottom: -2 }}
      />
      <span aria-hidden className="pointer-events-none absolute h-px bg-hairline" style={{ left: x, top: "50%", width: STUB }} />
    </>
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
function NodeButton({
  active, onClick, marker, label, tooltip, indent = 0, weight = "", fit = false,
  onEdit = null, editLabel = "Edit", isLast = false, through = [], descend = null,
}) {
  const padLeft = ROW_PAD[indent] ?? ROW_PAD[0];
  const room = onEdit ? "group-hover/node:pr-8 group-focus-within/node:pr-8 [@media(hover:none)]:pr-8" : "";
  return (
    <div className="group/node relative min-w-0">
      <TreeGuides depth={indent} isLast={isLast} through={through} />
      <TreeDescender x={descend} />
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? "page" : undefined}
        // ⚠️ THE FULL NAME IS THE TITLE, AND THE TITLE IS A STRING. The rail is
        // resizable and the names are long, so a truncated row still needs a way
        // to read the rest — but a portal tooltip firing on every row made moving
        // through the tree flicker. The browser's own title does the same job
        // quietly and costs nothing.
        title={typeof tooltip === "string" ? tooltip : undefined}
        style={{ paddingLeft: padLeft }}
        className={`w-full min-w-0 flex items-center gap-2 pr-2 ${room} py-1 text-left text-[12px]`}
      >
        {/* ⚠️ THE HIGHLIGHT HUGS THE NAME, NOT THE ROW. A full-width bar reads as
            a selected BAND across the rail and swallows the guide lines running
            under it, so the tree lost its shape exactly where you were working.
            Around the name it reads as "this file", the way a file tree marks
            one. flex-1 stays on the wrapper so the marker keeps the right edge;
            the pill inside it sizes to the text and truncates there. */}
        <span className="min-w-0 flex-1">
          <span
            className={`inline-block max-w-full truncate rounded-md px-1.5 py-0.5 align-middle transition-colors ${
              active ? "bg-plum/15 text-plum font-medium" : `text-ink group-hover/node:bg-slate/8 ${weight}`
            }`}
            data-rail-fit={fit || undefined}
            data-rail-fit-room={fit && onEdit ? 24 : undefined}
          >
            {label}
          </span>
        </span>
        {marker}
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
