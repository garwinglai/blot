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

  const red = alert.tone === "red";
  return (
    <div
      className={`flex gap-3 rounded-xl border px-4 py-3 ${
        red ? "border-red-200 bg-red-50" : "border-amber-200 bg-amber-50"
      }`}
    >
      <ExclamationTriangleIcon className={`w-5 h-5 shrink-0 mt-0.5 ${red ? "text-red-600" : "text-amber-600"}`} />
      <div className="min-w-0">
        <p className={`text-sm font-medium ${red ? "text-red-800" : "text-amber-900"}`}>{alert.title}</p>
        <p className={`text-[13px] mt-0.5 leading-relaxed ${red ? "text-red-700" : "text-amber-800"}`}>
          {alert.detail}
        </p>
      </div>
    </div>
  );
}
