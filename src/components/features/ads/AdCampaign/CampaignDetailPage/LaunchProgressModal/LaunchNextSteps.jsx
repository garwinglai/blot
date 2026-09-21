"use client";

import { ArrowTopRightOnSquareIcon } from "@heroicons/react/24/outline";
import { buildAdsManagerAdUrl } from "./launchSteps";

/**
 * What to do now, in order, ending on the button that is right there.
 *
 * ⚠️ The last step is "come back and click Go live now" because the campaign is
 * PAUSED and nothing spends until they do. Without it the modal reads as a
 * receipt and the owner closes it, leaving a launched campaign that never runs.
 *
 * The ad links live HERE rather than beside the checkbox, inside the step that
 * uses them, so the list never needs a positional word ("the ads on the left")
 * that stops being true when the grid collapses to one column.
 */
export default function LaunchNextSteps({
  ads = [], adAccountId, businessId = null, canGoLive = true, alreadyLive = false,
}) {
  const needsLabel = ads.length > 0;

  return (
    <div className="rounded-lg border border-slate/15 bg-coal/[0.02] p-3.5">
      <p className="text-[13px] font-semibold text-ink">What to do now</p>

      <ol className="mt-2 space-y-2.5">
        {needsLabel && (
          <Step n={1} text="Open each ad and tick the box:">
            <ul className="mt-1.5 space-y-0.5">
              {ads.map((ad) => (
                <li key={ad.name}>
                  <a
                    href={buildAdsManagerAdUrl(adAccountId, ad.ids, businessId)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group flex items-center gap-1.5 rounded-md px-1.5 py-1 text-[12px] font-medium text-ink transition-colors hover:bg-plum/[0.07]"
                  >
                    <span className="min-w-0 flex-1 truncate" title={ad.name}>{ad.name}</span>
                    <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5 shrink-0 text-slate transition-colors group-hover:text-plum" />
                  </a>
                </li>
              ))}
            </ul>
          </Step>
        )}

        <Step n={needsLabel ? 2 : 1} text={needsLabel
          ? "Publish the ad in Meta, and check it looks right."
          : "Open your ads in Meta and check they look right."} />

        {!alreadyLive && (
          <Step
            n={needsLabel ? 3 : 2}
            text={canGoLive
              ? 'Come back here and click "Go live now". Nothing spends until you do.'
              : "Nothing spends until your Meta app is approved and you take it live."}
          />
        )}
      </ol>

      <p className="mt-3 border-t border-slate/10 pt-2.5 text-[12px] leading-relaxed text-slate">
        Meta reviews new ads before they can run, usually within 24 hours. We&apos;ll tell you when
        it clears.
      </p>
    </div>
  );
}

function Step({ n, text, children }) {
  return (
    <li className="flex gap-2 text-[12px] leading-relaxed text-slate">
      <span className="shrink-0 tabular-nums font-medium text-slate/70">{n}.</span>
      <span className="min-w-0 flex-1">
        {text}
        {children}
      </span>
    </li>
  );
}
