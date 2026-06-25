"use client";

import { ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { useMetaCampaign } from "@/hooks";
import { resolveDeliveryAlert } from "../CampaignHeader/deliveryStatus";

// Top-of-view alert that explains why a live campaign isn't spending — the
// budget/ad-set-paused, in-review, rejected, billing, account-block, or just
// "active but $0 spend lately" cases. Renders nothing when it's delivering.
export default function DeliveryBanner({ campaign, accountStatus }) {
  // Recent full-day spend (yesterday) so "active but not spending" fires even
  // while the user views the lifetime range. SWR-cached; no focus revalidation.
  const { campaign: recent } = useMetaCampaign(campaign.id, { datePreset: "yesterday" });
  const alert = resolveDeliveryAlert(campaign, accountStatus, recent?.insights?.spend);
  if (!alert) return null;

  // One calm, on-brand treatment for every delivery problem — apricot is Blot's "needs
  // attention" color (same as the verdict pill), not an alarming hard red.
  return (
    <div className="flex gap-3 rounded-xl border border-apricot/30 bg-apricot/[0.06] px-4 py-3">
      <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-px text-apricot" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-[14px] font-semibold text-ink">{alert.title}</p>
        <p className="text-[13px] mt-0.5 leading-relaxed text-ink/65">{alert.detail}</p>
      </div>
    </div>
  );
}
