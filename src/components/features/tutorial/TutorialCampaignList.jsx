"use client";

/**
 * The campaigns Blot just found on the ad account, by name.
 *
 * ⚠️ NAMING THEM IS THE ENTIRE POINT. "You have 2 campaigns" is a number the
 * owner already knew; their own campaign names read back to them is the first
 * proof in the whole walkthrough that Blot is looking at THEIR account rather
 * than reciting a script. This is the step right after they handed over access,
 * which is exactly when that needs demonstrating.
 *
 * ⚠️ NOT CLICKABLE, LIKE TutorialRankedList. The one thing to click on this step
 * is the Open Campaigns row below it, and a list of bordered campaign rows would
 * compete with it.
 *
 * The status is Meta's `effective_status`, shown raw-ish because ACTIVE and
 * PAUSED are words this owner reads in Ads Manager every day. It is omitted
 * rather than guessed when Meta did not send one.
 */
export default function TutorialCampaignList({ items, moreLabel }) {
  if (!items?.length) return null;

  return (
    <ul className="my-2.5 space-y-1">
      {items.map((c) => (
        <li key={c.id} className="flex items-baseline gap-2 text-[14px] leading-relaxed text-ink">
          <span className="mt-[9px] h-1 w-1 shrink-0 self-start rounded-full bg-slate" aria-hidden="true" />
          <span className="min-w-0 break-words">{c.name}</span>
          {c.status && (
            <span className="shrink-0 text-[12px] uppercase tracking-wide text-slate">
              {c.status.replace(/_/g, " ").toLowerCase()}
            </span>
          )}
        </li>
      ))}
      {/* Already a finished sentence — see TutorialStepBlock, which owns the
          fragment assembly for this step. */}
      {moreLabel && <li className="pl-3 text-[13px] text-slate">{moreLabel}</li>}
    </ul>
  );
}
