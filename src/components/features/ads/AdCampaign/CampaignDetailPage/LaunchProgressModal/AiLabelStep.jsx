"use client";

/**
 * The box Meta needs ticked, and why. Left column of the success modal.
 *
 * Meta exposes no Marketing API field for its AI-media declaration (see
 * lib/ads/creative/aiMediaDisclosure.js), so it has to be ticked by hand. This
 * panel is the WHAT: the checkbox drawn as Ads Manager draws it, so the owner
 * recognises it on sight, plus the one line of why that changes behaviour.
 *
 * ⚠️ The HOW lives beside it in LaunchNextSteps, which owns the ad links. Steps
 * and the things the steps act on were one block before, and the block read as a
 * wall. The owner's eye goes left to see what they are looking for, right to see
 * what to do with it.
 *
 * Renders nothing when no ad needs it.
 */
export default function AiLabelStep({ ads = [], total = 0 }) {
  if (!ads.length) return null;
  const every = total > 0 && ads.length >= total;
  // The noun follows the TOTAL, not the count: "1 of 2 ads", never "1 of 2 ad".
  const subject = !every
    ? `${ads.length} of ${total} ads`
    : total === 1
      ? "your ad"
      : `all ${total} ads`;

  return (
    <div className="rounded-lg border border-slate/15 border-l-2 border-l-plum/30 bg-paper p-3.5">
      <p className="text-[13px] font-semibold text-ink">Tick the AI box on {subject}</p>

      <div className="mt-2.5 flex items-start gap-2 rounded-md border border-slate/20 bg-card px-2.5 py-2">
        <span
          aria-hidden="true"
          className="mt-[2px] h-3.5 w-3.5 shrink-0 rounded-[3px] border-2 border-slate/50 bg-paper"
        />
        <p className="text-[12px] leading-snug text-ink">
          Ad includes media created or edited with AI
        </p>
      </div>

      <p className="mt-2.5 text-[12px] leading-relaxed text-slate">
        Meta needs this checked for AI generated images or they may reject your ads.
      </p>
    </div>
  );
}
