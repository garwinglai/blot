"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { PlusIcon } from "@heroicons/react/24/outline";
import { CenteredLayout } from "@/components/layout";
import { GlowEffect } from "@/components/ui";
import { useIntegrations, useMetaAccounts, useMetaCampaigns } from "@/hooks";
import { GLOW_COLORS } from "@/constants/glowColors";
import CampaignFilters from "./CampaignFilters";
import CampaignList from "./CampaignList";
import EmptyState from "./EmptyState";
import AdAccountSwitcher from "../AdAccountSwitcher";
import DatePresetFilter from "../DatePresetFilter";

export default function CampaignsPage() {
  const { integrations } = useIntegrations();
  const { accounts: metaAccounts, isLoading: accountsLoading } = useMetaAccounts();
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const [datePreset, setDatePreset] = useState("maximum");
  const [activeFilter, setActiveFilter] = useState("all");
  const [isButtonHovered, setIsButtonHovered] = useState(false);

  // Debug state for API testing
  const [debugData, setDebugData] = useState(null);
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugError, setDebugError] = useState(null);
  const [activeDebugTab, setActiveDebugTab] = useState("campaigns");

  const metaIntegration = integrations?.find((i) => i.platform === "meta" && i.is_active);
  const isConnected = !!metaIntegration || metaAccounts.length > 0;

  // Auto-select first account when accounts load
  useEffect(() => {
    if (metaAccounts.length > 0 && !selectedAccountId) {
      setSelectedAccountId(metaAccounts[0].id);
    }
  }, [metaAccounts, selectedAccountId]);

  // Fetch campaigns from API
  const { 
    campaigns, 
    accountStatus,
    isLoading: campaignsLoading, 
    error: campaignsError 
  } = useMetaCampaigns({ adAccountId: selectedAccountId, datePreset });

  const filteredCampaigns = activeFilter === "all" 
    ? campaigns 
    : campaigns.filter((c) => c.status.toLowerCase() === activeFilter);

  // Debug fetch functions
  const fetchDebugData = async (endpoint, label) => {
    setDebugLoading(true);
    setDebugError(null);
    setActiveDebugTab(label);
    try {
      // Add adAccountId to the endpoint if selected
      const separator = endpoint.includes("?") ? "&" : "?";
      const url = selectedAccountId ? `${endpoint}${separator}adAccountId=${selectedAccountId}` : endpoint;
      const res = await fetch(url);
      const data = await res.json();
      if (!res.ok) {
        setDebugError(data.error || `HTTP ${res.status}`);
        setDebugData(null);
      } else {
        setDebugData(data);
      }
    } catch (err) {
      setDebugError(err.message);
      setDebugData(null);
    } finally {
      setDebugLoading(false);
    }
  };

  const debugButtons = [
    { label: "accounts", endpoint: "/api/integrations/meta/accounts", description: "Connected Accounts" },
    { label: "campaigns", endpoint: "/api/ads/meta/campaigns", description: "All Campaigns" },
    { label: "adsets", endpoint: "/api/ads/meta/adsets", description: "All Ad Sets" },
    { label: "ads", endpoint: "/api/ads/meta/ads", description: "All Ads" },
    { label: "insights-daily", endpoint: "/api/ads/meta/insights?preset=daily&datePreset=last_30d", description: "Daily Insights (30d)" },
    { label: "insights-demographics", endpoint: "/api/ads/meta/insights?preset=demographics&datePreset=last_30d", description: "Demographics" },
    { label: "insights-account", endpoint: "/api/ads/meta/insights?preset=account&datePreset=last_30d", description: "Account Summary" },
  ];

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
        ) : campaignsLoading ? (
          <div className="py-12 text-center">
            <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-slate">Loading campaigns...</p>
          </div>
        ) : campaignsError ? (
          <div className="py-12 text-center">
            <p className="text-red-600 mb-2">Failed to load campaigns</p>
            <p className="text-sm text-slate">{campaignsError}</p>
          </div>
        ) : campaigns.length === 0 ? (
          <EmptyState type="no-campaigns" />
        ) : (
          <>
            {/* Date filter above status filters */}
            <div className="mb-4">
              <DatePresetFilter value={datePreset} onChange={setDatePreset} />
            </div>

            {/* Filters row with account switcher on the right */}
            <div className="flex items-center justify-between mb-6">
              <CampaignFilters 
                activeFilter={activeFilter} 
                onFilterChange={setActiveFilter}
                campaigns={campaigns}
              />
              <AdAccountSwitcher
                accounts={metaAccounts}
                selectedAccountId={selectedAccountId}
                onSelect={setSelectedAccountId}
                isLoading={accountsLoading}
              />
            </div>
            <CampaignList 
              campaigns={filteredCampaigns} 
              sortByStatus={activeFilter === "all"}
              accountStatus={accountStatus}
            />
          </>
        )}

        {/* Debug Panel */}
        <div className="mt-12 border-t border-slate/20 pt-8">
          <h2 className="text-xl font-semibold text-ink mb-4">🔧 API Debug Panel</h2>
          <p className="text-sm text-slate mb-4">Test Meta API routes and verify data</p>
          
          {/* Debug Buttons */}
          <div className="flex flex-wrap gap-2 mb-6">
            {debugButtons.map((btn) => (
              <button
                key={btn.label}
                onClick={() => fetchDebugData(btn.endpoint, btn.label)}
                disabled={debugLoading}
                className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
                  activeDebugTab === btn.label
                    ? "bg-plum text-white"
                    : "bg-slate/10 text-ink hover:bg-slate/20"
                } disabled:opacity-50`}
              >
                {btn.description}
              </button>
            ))}
          </div>

          {/* Loading State */}
          {debugLoading && (
            <div className="bg-slate/5 rounded-lg p-4 text-center text-slate">
              Loading...
            </div>
          )}

          {/* Error State */}
          {debugError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
              <strong>Error:</strong> {debugError}
            </div>
          )}

          {/* Data Display */}
          {debugData && !debugLoading && (
            <div className="bg-slate/5 rounded-lg overflow-hidden">
              <div className="bg-slate/10 px-4 py-2 flex items-center justify-between">
                <span className="text-sm font-medium text-ink">
                  {activeDebugTab.toUpperCase()} Response
                </span>
                <span className="text-xs text-slate">
                  {debugData.count !== undefined && `${debugData.count} items`}
                </span>
              </div>
              <pre className="p-4 text-xs text-ink overflow-auto max-h-[600px]">
                {JSON.stringify(debugData, null, 2)}
              </pre>
            </div>
          )}
        </div>
      </div>
    </CenteredLayout>
  );
}
