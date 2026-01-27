"use client";

import { useState } from "react";
import Link from "next/link";
import { PlusIcon } from "@heroicons/react/24/outline";
import { CenteredLayout } from "@/components/layout";
import { GlowEffect } from "@/components/ui";
import { useIntegrations } from "@/hooks";
import { GLOW_COLORS } from "@/constants/glowColors";
import CampaignFilters from "./CampaignFilters";
import CampaignList from "./CampaignList";
import EmptyState from "./EmptyState";
import { MOCK_CAMPAIGNS } from "./mockData";

export default function CampaignsPage() {
  const { integrations } = useIntegrations();
  const [activeFilter, setActiveFilter] = useState("all");
  const [isButtonHovered, setIsButtonHovered] = useState(false);

  const metaIntegration = integrations?.find((i) => i.platform === "meta" && i.is_active);
  const isConnected = !!metaIntegration;

  // TODO: Replace with useCampaigns hook when API is ready
  const campaigns = MOCK_CAMPAIGNS;
  const filteredCampaigns = activeFilter === "all" 
    ? campaigns 
    : campaigns.filter((c) => c.status.toLowerCase() === activeFilter);

  return (
    <CenteredLayout>
      <div className="py-8">
        <header className="mb-8 flex items-start justify-between">
          <div>
            <h1 className="text-3xl font-semibold text-ink mb-2">Campaigns</h1>
            <p className="text-slate">View and manage your Meta ad campaigns</p>
          </div>
          <div
            className="relative inline-block"
            onMouseEnter={() => setIsButtonHovered(true)}
            onMouseLeave={() => setIsButtonHovered(false)}
          >
            <GlowEffect
              colors={GLOW_COLORS}
              mode="rotate"
              blur="medium"
              duration={isButtonHovered ? 1 : 5}
              scale={isButtonHovered ? 1.1 : 1}
              className="rounded-lg transition-transform duration-300"
            />
            <Link
              href="/home"
              className="relative inline-flex items-center gap-2 px-4 py-2 bg-ink text-white text-sm font-medium rounded-lg hover:bg-ink/90 transition-colors"
            >
              <PlusIcon className="w-4 h-4" />
              New Campaign
            </Link>
          </div>
        </header>

        {!isConnected ? (
          <EmptyState type="not-connected" />
        ) : campaigns.length === 0 ? (
          <EmptyState type="no-campaigns" />
        ) : (
          <>
            <CampaignFilters 
              activeFilter={activeFilter} 
              onFilterChange={setActiveFilter}
              campaigns={campaigns}
            />
            <CampaignList campaigns={filteredCampaigns} sortByStatus={activeFilter === "all"} />
          </>
        )}
      </div>
    </CenteredLayout>
  );
}
