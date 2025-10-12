"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function CampaignsList() {
  const pathname = usePathname();
  const [campaigns] = useState([
    {
      id: 1,
      title: "Run Facebook ads for $100",
    },
    {
      id: 2,
      title: "3 week social media campaign",
    },
    {
      id: 3,
      title: "Email sequence for leads",
    },
    {
      id: 4,
      title: "Google Ads setup",
    },
    {
      id: 5,
      title: "Influencer outreach campaign",
    },
  ]);

  return (
    <div className="flex-1 overflow-y-auto">
      <div className="p-3">
        {campaigns.map((campaign, index) => {
          const isActive = pathname === `/campaigns/${campaign.id}`;
          
          return (
            <div key={campaign.id}>
              <Link
                href={`/campaigns/${campaign.id}`}
                className={`block p-3 rounded-lg cursor-pointer transition-colors duration-150 group border ${
                  isActive
                    ? "bg-blue-50 border-blue-200 shadow-sm"
                    : "border-transparent hover:bg-gray-50 hover:border-gray-200 hover:shadow-sm"
                }`}
              >
                <h3
                  className={`text-sm font-medium line-clamp-1 transition-colors ${
                    isActive
                      ? "text-blue-700"
                      : "text-gray-900 group-hover:text-blue-600"
                  }`}
                >
                  {campaign.title}
                </h3>
              </Link>
              {index < campaigns.length - 1 && (
                <div className="my-2 border-t border-gray-100"></div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

