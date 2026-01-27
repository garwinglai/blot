"use client";

import { useState } from "react";
import { CenteredLayout } from "@/components/layout";
import { useIntegrations } from "@/hooks";
import CampaignFilters from "./CampaignFilters";
import CampaignList from "./CampaignList";
import EmptyState from "./EmptyState";
import { MOCK_CAMPAIGNS } from "./mockData";

export default function CampaignsPage() {
  const { integrations } = useIntegrations();
  const [activeFilter, setActiveFilter] = useState("all");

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
        <header className="mb-8">
          <h1 className="text-3xl font-semibold text-ink mb-2">Campaigns</h1>
          <p className="text-slate">View and manage your Meta ad campaigns</p>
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
            <CampaignList campaigns={filteredCampaigns} />
          </>
        )}
      </div>
    </CenteredLayout>
  );
}
