"use client";

import InfoTip from "./InfoTip";

/**
 * One setting: its label, and the control that edits it. Nothing else.
 *
 * ⚠️ NO PROSE ON THE PAGE. Every field used to carry a line of help and often a
 * second line of Blot's reasoning, so four settings filled a screen and the
 * controls were the smallest thing on it. `info` puts that writing behind an "i"
 * beside the label, and the drawer that edits the field carries the longer
 * version next to the options themselves — which is where it is actually useful,
 * because that is the moment someone is choosing.
 *
 * ⚠️ `needed` IS APRICOT, THE SAME APRICOT AS THE TREE'S "!" MARKER. Someone
 * lands on a page because a row in the tree was flagged, and the thing they are
 * hunting for has to be the same colour when they get here or they have to read
 * the whole form to find it.
 *
 * ⚠️ `needed` MARKS A FIELD THE DRAFT CANNOT LAUNCH WITHOUT, AND ONLY THAT. It
 * comes from lib/ads/plan/completeness, the same read the nav tree's ⚠ and the
 * launch gate use. Flagging anything else — a field Blot merely left at a
 * default — would train the owner to ignore the mark, and then it stops working
 * for the ones that matter.
 */
export function NeedsInput() {
  return (
    <span className="shrink-0 rounded-full bg-apricot/25 px-2 py-0.5 text-[11px] font-semibold text-apricot-deep ring-1 ring-apricot-deep/25">
      Needs your input
    </span>
  );
}

export default function SettingField({ label, htmlFor, info, needed = false, children }) {
  return (
    <div className="min-w-0">
      {(label || needed) && (
        <div className="mb-1.5 flex items-baseline justify-between gap-3">
          {label && (
            <label htmlFor={htmlFor} className="flex items-center gap-1.5 text-[13px] font-medium leading-tight text-ink">
              {label}
              {info && <InfoTip label={label}>{info}</InfoTip>}
            </label>
          )}
          {needed && <NeedsInput />}
        </div>
      )}
      {/* ⚠️ A RING, NOT A BORDER SWAP. Every control paints its own border, and
          overriding each one would mean teaching six components about a state
          none of them own. A ring sits outside the box, so one wrapper marks a
          select, a money input and a read-only value alike. */}
      <div className={needed ? "rounded-lg ring-2 ring-apricot-deep/60" : undefined}>{children}</div>
    </div>
  );
}
