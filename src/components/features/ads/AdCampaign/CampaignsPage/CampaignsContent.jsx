"use client";

import { useState } from "react";
import Link from "next/link";
import { PlusIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { GlowEffect } from "@/components/ui";
import { useCampaigns } from "@/hooks/campaign";
import { GLOW_COLORS } from "@/constants/glowColors";
import CampaignFilters from "./CampaignFilters";
import CampaignList from "./CampaignList";
import EmptyState from "./EmptyState";

export default function CampaignsContent({ onSelectCampaign }) {
  const { openPanel } = useWorkspace();
  const { campaigns, isLoading, error } = useCampaigns();
  const [activeFilter, setActiveFilter] = useState("all");
  const [isButtonHovered, setIsButtonHovered] = useState(false);

  // Map DB campaigns to the shape CampaignList/CampaignCard expect
  const mappedCampaigns = campaigns.map((c) => ({
    id: c.id,
    name: c.name,
    status: c.status === "live" ? "ACTIVE" : c.status === "paused" ? "PAUSED" : c.status.toUpperCase(),
    effectiveStatus: c.status === "live" ? "ACTIVE" : c.status === "paused" ? "PAUSED" : null,
    hasIssues: false,
    issuesInfo: null,
    insights: null,
    // Pass through for filtering
    _dbStatus: c.status,
    health: c.health,
    source: c.source,
  }));

  const filteredCampaigns =
    activeFilter === "all"
      ? mappedCampaigns
      : mappedCampaigns.filter((c) => c._dbStatus === activeFilter);

  return (
    <div className="py-6">
      <header className="mb-8 flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-semibold text-ink mb-2">Campaigns</h1>
          <p className="text-slate">Your campaigns across all stages</p>
        </div>
        <div className="flex items-center gap-3">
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
        </div>
      </header>

      {isLoading ? (
        <div className="py-12 text-center">
          <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-slate">Loading campaigns...</p>
        </div>
      ) : error ? (
        <div className="py-12 text-center">
          <p className="text-red-600 mb-2">Failed to load campaigns</p>
        </div>
      ) : campaigns.length === 0 ? (
        <EmptyState type="no-campaigns" />
      ) : (
        <>
          <div className="flex items-center justify-between mb-6">
            <CampaignFilters
              activeFilter={activeFilter}
              onFilterChange={setActiveFilter}
              campaigns={mappedCampaigns}
            />
          </div>
          <CampaignList
            campaigns={filteredCampaigns}
            sortByStatus={activeFilter === "all"}
            onSelectCampaign={onSelectCampaign}
          />
        </>
      )}
    </div>
  );
}
