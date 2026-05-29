"use client";

import { useMemo } from "react";
import BlobbyHeader from "@/components/features/home/WelcomeMessage/BlobbyHeader";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";
import { getPlanProductName } from "@/lib/ads/plan/planAccessors";

/**
 * Screen 1 of the chat-driven creative tab. Renders when no creatives have
 * been drafted yet (cohort_drafts is empty or has no rows). Pure presentation
 * — all work happens in the chat panel. As Blot fills cohort_drafts via
 * tools, the parent flips to Screen 2/3.
 *
 * Intentionally minimal: a centered logo + invitation. No buttons, no
 * controls — chat is the only path forward.
 */
export default function CreativeHeroState({ plan }) {
  const summary = useMemo(() => {
    const data = plan?.plan_data || {};
    const { adCount, angleCount } = getAdAndAngleCounts(data);
    const product = getPlanProductName(data);
    return { adCount, anglesPlanned: angleCount, product };
  }, [plan?.plan_data]);

  const adsLabel =
    summary.adCount > 0 ? `${summary.adCount} ad${summary.adCount === 1 ? "" : "s"}` : null;
  const anglesLabel =
    summary.anglesPlanned > 0
      ? `${summary.anglesPlanned} angle${summary.anglesPlanned === 1 ? "" : "s"}`
      : null;

  const planSentence = (() => {
    if (!summary.product) return null;
    const parts = [];
    if (adsLabel) parts.push(`We're drafting ${adsLabel}`);
    if (anglesLabel) parts.push(`across ${anglesLabel}`);
    parts.push(`for ${summary.product}`);
    return parts.join(" ") + ".";
  })();

  return (
    <div className="h-full flex flex-col items-center justify-center px-6 py-12">
      <div className="max-w-md text-center">
        <BlobbyHeader />
        <h2 className="text-[20px] font-semibold text-ink mb-3 leading-tight">
          Let&apos;s build your ads.
        </h2>
        {planSentence ? (
          <p className="text-[13px] text-slate/75 leading-relaxed">{planSentence}</p>
        ) : (
          <p className="text-[13px] text-slate/75 leading-relaxed">
            Confirm your structure in chat. Blot drafts every ad and you edit here.
          </p>
        )}
      </div>
    </div>
  );
}
