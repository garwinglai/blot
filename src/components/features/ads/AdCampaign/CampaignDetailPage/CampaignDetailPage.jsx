"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeftIcon } from "@heroicons/react/24/outline";
import { CenteredLayout } from "@/components/layout";
import CampaignInsights from "./CampaignInsights";
import CampaignChat from "./CampaignChat";
import { MOCK_CAMPAIGNS } from "../CampaignsPage/mockData";

export default function CampaignDetailPage({ campaignId }) {
  // Debug state for API testing
  const [debugData, setDebugData] = useState(null);
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugError, setDebugError] = useState(null);
  const [activeDebugTab, setActiveDebugTab] = useState(null);

  // TODO: Replace with useCampaign(campaignId) hook
  const campaign = MOCK_CAMPAIGNS.find((c) => c.id === campaignId);

  // Debug fetch function
  const fetchDebugData = async (endpoint, label) => {
    setDebugLoading(true);
    setDebugError(null);
    setActiveDebugTab(label);
    try {
      const res = await fetch(endpoint);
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

  // Generate debug buttons based on campaignId
  const getDebugButtons = () => [
    { 
      label: "campaign", 
      endpoint: `/api/ads/meta/campaigns/${campaignId}`, 
      description: "This Campaign" 
    },
    { 
      label: "adsets", 
      endpoint: `/api/ads/meta/adsets?campaignId=${campaignId}`, 
      description: "Campaign Ad Sets" 
    },
    { 
      label: "ads", 
      endpoint: `/api/ads/meta/ads?campaignId=${campaignId}`, 
      description: "Campaign Ads" 
    },
    { 
      label: "insights-daily", 
      endpoint: `/api/ads/meta/insights?objectId=${campaignId}&preset=daily&datePreset=last_30d`, 
      description: "Daily Insights" 
    },
    { 
      label: "insights-demographics", 
      endpoint: `/api/ads/meta/insights?objectId=${campaignId}&preset=demographics&datePreset=last_30d`, 
      description: "Demographics" 
    },
    { 
      label: "insights-placement", 
      endpoint: `/api/ads/meta/insights?objectId=${campaignId}&preset=placement&datePreset=last_30d`, 
      description: "Placements" 
    },
    { 
      label: "insights-country", 
      endpoint: `/api/ads/meta/insights?objectId=${campaignId}&preset=country&datePreset=last_30d`, 
      description: "Countries" 
    },
  ];

  if (!campaign) {
    return (
      <CenteredLayout>
        <div className="text-center py-12">
          <p className="text-slate mb-4">Campaign not found in mock data</p>
          <p className="text-sm text-slate/70 mb-6">Campaign ID: {campaignId}</p>
          
          {/* Debug panel for testing with real campaign ID */}
          <div className="mt-8 border-t border-slate/20 pt-8 text-left max-w-4xl mx-auto">
            <h2 className="text-xl font-semibold text-ink mb-4">🔧 API Debug Panel</h2>
            <p className="text-sm text-slate mb-4">Test with campaign ID: {campaignId}</p>
            
            <div className="flex flex-wrap gap-2 mb-6">
              {getDebugButtons().map((btn) => (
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

            {debugLoading && (
              <div className="bg-slate/5 rounded-lg p-4 text-center text-slate">
                Loading...
              </div>
            )}

            {debugError && (
              <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
                <strong>Error:</strong> {debugError}
              </div>
            )}

            {debugData && !debugLoading && (
              <div className="bg-slate/5 rounded-lg overflow-hidden">
                <div className="bg-slate/10 px-4 py-2 flex items-center justify-between">
                  <span className="text-sm font-medium text-ink">
                    {activeDebugTab?.toUpperCase()} Response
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
          
          <Link href="/ads/campaign" className="text-plum hover:underline mt-8 inline-block">
            Back to campaigns
          </Link>
        </div>
      </CenteredLayout>
    );
  }

  return (
    <CenteredLayout>
      <Header campaign={campaign} />
      <div className="flex gap-6">
        <div className="flex-1">
          <CampaignInsights campaign={campaign} />
        </div>
        <div className="w-px bg-slate/15 shrink-0" />
        <div className="w-[320px] shrink-0">
          <CampaignChat campaign={campaign} />
        </div>
      </div>

      {/* Debug Panel */}
      <div className="mt-12 border-t border-slate/20 pt-8 pb-8">
        <h2 className="text-xl font-semibold text-ink mb-4">🔧 API Debug Panel</h2>
        <p className="text-sm text-slate mb-4">Test Meta API routes for campaign: {campaignId}</p>
        
        <div className="flex flex-wrap gap-2 mb-6">
          {getDebugButtons().map((btn) => (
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

        {debugLoading && (
          <div className="bg-slate/5 rounded-lg p-4 text-center text-slate">
            Loading...
          </div>
        )}

        {debugError && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
            <strong>Error:</strong> {debugError}
          </div>
        )}

        {debugData && !debugLoading && (
          <div className="bg-slate/5 rounded-lg overflow-hidden">
            <div className="bg-slate/10 px-4 py-2 flex items-center justify-between">
              <span className="text-sm font-medium text-ink">
                {activeDebugTab?.toUpperCase()} Response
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
    </CenteredLayout>
  );
}

const STATUS_STYLES = {
  active: { text: "text-emerald-600", dot: "bg-emerald-600" },
  paused: { text: "text-amber-600", dot: "bg-amber-600" },
  draft: { text: "text-slate", dot: "bg-slate" },
};

function Header({ campaign }) {
  const styles = STATUS_STYLES[campaign.status.toLowerCase()] || STATUS_STYLES.draft;

  return (
    <header className="mb-8">
      <Link 
        href="/ads/campaign" 
        className="inline-flex items-center gap-2 text-sm text-slate hover:text-ink transition-colors mb-8"
      >
        <ArrowLeftIcon className="w-4 h-4" />
        Back to campaigns
      </Link>
      <span className={`flex items-center gap-1.5 text-sm font-light mb-2 ${styles.text}`}>
        <span className={`w-2 h-2 rounded-full ${styles.dot}`} />
        {campaign.status}
      </span>
      <h1 className="text-3xl font-semibold text-ink">{campaign.name}</h1>
      <p className="text-slate mt-1">{campaign.objective}</p>
    </header>
  );
}
