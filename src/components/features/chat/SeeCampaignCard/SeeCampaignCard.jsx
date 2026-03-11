"use client";

import { useRouter } from "next/navigation";
import { ChartBarIcon } from "@heroicons/react/24/outline";

export default function SeeCampaignCard({ campaignId, conversationId }) {
  const router = useRouter();

  if (!campaignId) return null;

  const href = conversationId
    ? `/ads/campaign/${campaignId}?conversationId=${conversationId}`
    : `/ads/campaign/${campaignId}`;

  return (
    <button
      type="button"
      onClick={() => router.push(href)}
      className="mt-3 inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate/15 text-sm font-medium text-ink hover:bg-slate/5 active:bg-slate/10 transition-colors"
    >
      <ChartBarIcon className="w-4 h-4 text-slate" />
      See Campaign
    </button>
  );
}
