"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";

export default function CampaignOverview({ campaign }) {
  const details = [
    { label: "Campaign ID", value: campaign.id },
    { label: "Objective", value: campaign.objective },
    { label: "Buying Type", value: campaign.buyingType || "Auction" },
    { label: "Bid Strategy", value: formatBidStrategy(campaign.bidStrategy) },
  ];

  if (campaign.specialAdCategories?.length > 0) {
    details.push({
      label: "Special Ad Categories",
      value: campaign.specialAdCategories.join(", "),
    });
  }

  return (
    <section>
      <h2 className="text-lg font-medium text-ink mb-4">Campaign Details</h2>
      <div className="bg-slate/5 rounded-xl p-4 relative">
        <dl className="grid grid-cols-2 gap-4">
          {details.map((item) => (
            <div key={item.label}>
              <dt className="text-xs text-slate mb-1">{item.label}</dt>
              <dd className="text-sm font-medium text-ink">{item.value}</dd>
            </div>
          ))}
        </dl>
        <DetailsTooltip />
      </div>
    </section>
  );
}

function DetailsTooltip() {
  return (
    <div className="absolute bottom-3 right-3 group">
      <InformationCircleIcon className="w-4 h-4 text-slate/40 hover:text-slate/60" />
      <div className="absolute bottom-full right-0 mb-2 z-20 hidden group-hover:block">
        <div className="bg-ink text-white text-xs p-3 rounded-lg shadow-lg w-64">
          <p className="font-medium mb-2">Campaign Details Guide</p>
          <ul className="space-y-1.5">
            <li><span className="text-white/70">Campaign ID:</span> Unique identifier</li>
            <li><span className="text-white/70">Objective:</span> Campaign goal (leads, sales)</li>
            <li><span className="text-white/70">Buying Type:</span> How you pay (Auction/Reservation)</li>
            <li><span className="text-white/70">Bid Strategy:</span> Delivery optimization method</li>
          </ul>
        </div>
      </div>
    </div>
  );
}

function formatBidStrategy(strategy) {
  if (!strategy) return "Lowest Cost";
  const map = {
    LOWEST_COST_WITHOUT_CAP: "Lowest Cost",
    LOWEST_COST_WITH_BID_CAP: "Bid Cap",
    COST_CAP: "Cost Cap",
    MINIMUM_ROAS: "Minimum ROAS",
  };
  return map[strategy] || strategy;
}
