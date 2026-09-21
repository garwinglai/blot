"use client";

import PlanContextRow from "../PlanBriefView/v5/PlanContext/PlanContextRow";

/**
 * The AI-media declaration, as one row on the Review page.
 *
 * Meta requires advertisers to declare AI-made pictures with a checkbox on the
 * ad and exposes no Marketing API field for it (see aiMediaDisclosure.js), so
 * Blot cannot tick it.
 *
 * ⚠️ It COUNTS here and NAMES them after the push. The ad names Ads Manager
 * shows are decided at push time (they carry the launch date), so before launch
 * there is nothing to name and nothing to link to. The success modal does both —
 * LaunchProgressModal/AiLabelStep.
 *
 * The aside is directions, not an essay: where to go, what to click, why.
 */
export default function AiLabelRow({ count, total }) {
  if (!count) return null;
  const every = total > 0 && count >= total;

  return (
    <PlanContextRow
      label="AI label"
      aside={
        <div className="space-y-2">
          <ol className="space-y-1">
            {[
              "Open Meta Ads Manager and go to the Ads tab.",
              "Select an ad and click Edit.",
              "Tick this box under the ad's creative, then publish.",
            ].map((step, i) => (
              <li key={i} className="flex gap-2 leading-relaxed">
                <span className="shrink-0 tabular-nums text-slate/70">{i + 1}.</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>

          <div className="flex items-start gap-2 rounded-md border border-slate/20 bg-card px-2.5 py-2">
            <span
              aria-hidden="true"
              className="mt-[2px] h-3.5 w-3.5 shrink-0 rounded-[3px] border-2 border-slate/50 bg-paper"
            />
            <p className="text-[12px] leading-snug text-ink">
              Ad includes media created or edited with AI
            </p>
          </div>

          <p className="leading-relaxed">
            Meta requires it when a picture was made with AI. Skip it and the ad can be rejected on
            review. Blot links you straight to each ad once you launch.
          </p>
        </div>
      }
    >
      Tick Meta&apos;s AI box on {every ? `all ${total}` : `${count} of ${total}`} ads after launch
    </PlanContextRow>
  );
}
