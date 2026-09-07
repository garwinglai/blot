"use client";

import LockedCard, { Ghosts } from "./LockedCard";

/**
 * What Blot worked out about the buyer, before they have an account.
 *
 * ⚠️ THE LINE BETWEEN THIS AND THE REST OF THE BRAND KIT IS OBSERVED VERSUS
 * INFERRED. The name, the description, the colours, the voice and the audience
 * sentence are all restatements of what the site already says — the visitor
 * could read them off their own homepage, and showing them is what proves the
 * crawl happened. Nothing on a homepage lists what its buyers struggle with, so
 * these are Blot's own conclusions, and they are the feedstock every ad angle is
 * later built from. That is the work being bought.
 *
 * ⚠️ THE COUNTS ARE REAL AND THE BARS ARE NOT. leadStore.toPublicBrand removes
 * the sentences server-side; this draws the shape and says how many there are,
 * which is what separates a wall from a bluff. See LockedCard.
 *
 * ⚠️ THE CHROME LIVES IN LockedCard NOW. This is the wall the other two were
 * made to match, so the lock, the sentence, the spacing and the button moved out
 * where all three read them. Only the two-column body is this file's own.
 */
export default function LockedStruggles({ painCount = 0, useCount = 0, onUnlock }) {
  return (
    <LockedCard
      text="Blot worked out what your buyers struggle with and what they actually use you for. Every ad angle it writes later starts here."
      onUnlock={onUnlock}
    >
      <div className="grid gap-5 @[26rem]:grid-cols-2">
        <div>
          {/* ⚠️ "USER" AND "PRODUCT" ARE DOING REAL WORK IN THESE TWO LABELS.
              "Pain points" and "Use cases" are ambiguous about WHOSE: an owner
              reading them on their own brand page reasonably takes them for the
              business's problems and the business's applications. They are the
              BUYER's problems and the PRODUCT's situations, which is the whole
              reason every ad angle starts here. Fix the label, not the tooltip. */}
          <h4 className="text-[12px] font-semibold uppercase tracking-wide text-ink">
            User pain points
            {painCount > 0 && <span className="ml-1.5 font-normal text-slate">{painCount}</span>}
          </h4>
          <Ghosts count={painCount || 3} />
        </div>
        <div>
          <h4 className="text-[12px] font-semibold uppercase tracking-wide text-ink">
            Product use cases
            {useCount > 0 && <span className="ml-1.5 font-normal text-slate">{useCount}</span>}
          </h4>
          <Ghosts count={useCount || 3} />
        </div>
      </div>
    </LockedCard>
  );
}
