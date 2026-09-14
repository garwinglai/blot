"use client";

import LockedCard, { Ghosts } from "./LockedCard";

/**
 * What Blot worked out about the buyer, before they have an account.
 *
 * The rest of the brand kit restates what the site says. Pain points and use
 * cases are Blot's own conclusions and feed every ad angle, so they stay locked.
 *
 * ⚠️ The counts are real and the bars are not. leadStore.toPublicBrand removes
 * the sentences server-side. The shared wall chrome lives in LockedCard.
 */
export default function LockedStruggles({ painCount = 0, useCount = 0, onUnlock }) {
  return (
    <LockedCard
      text="Blot worked out what your buyers struggle with and what they actually use you for. Every ad angle it writes later starts here."
      onUnlock={onUnlock}
    >
      <div className="grid gap-5 @[26rem]:grid-cols-2">
        <div>
          {/* "User" and "Product" say whose problems and situations these are.
              Without them an owner reads them as the business's own. */}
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
