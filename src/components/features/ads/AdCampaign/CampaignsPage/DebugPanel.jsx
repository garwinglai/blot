"use client";

import { useState } from "react";

const DEBUG_BUTTONS = [
  { label: "accounts", endpoint: "/api/integrations/meta/accounts", description: "Connected Accounts" },
  { label: "campaigns", endpoint: "/api/ads/meta/campaigns", description: "All Campaigns" },
  { label: "adsets", endpoint: "/api/ads/meta/adsets", description: "All Ad Sets" },
  { label: "ads", endpoint: "/api/ads/meta/ads", description: "All Ads" },
  { label: "insights-daily", endpoint: "/api/ads/meta/insights?preset=daily&datePreset=last_30d", description: "Daily Insights (30d)" },
  { label: "insights-demographics", endpoint: "/api/ads/meta/insights?preset=demographics&datePreset=last_30d", description: "Demographics" },
  { label: "insights-account", endpoint: "/api/ads/meta/insights?preset=account&datePreset=last_30d", description: "Account Summary" },
];

export default function DebugPanel({ selectedAccountId }) {
  const [debugData, setDebugData] = useState(null);
  const [debugLoading, setDebugLoading] = useState(false);
  const [debugError, setDebugError] = useState(null);
  const [activeDebugTab, setActiveDebugTab] = useState("campaigns");

  const fetchDebugData = async (endpoint, label) => {
    setDebugLoading(true);
    setDebugError(null);
    setActiveDebugTab(label);
    try {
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

  return (
    <div className="mt-12 border-t border-slate/20 pt-8">
      <h2 className="text-xl font-semibold text-ink mb-4">🔧 API Debug Panel</h2>
      <p className="text-sm text-slate mb-4">Test Meta API routes and verify data</p>

      <div className="flex flex-wrap gap-2 mb-6">
        {DEBUG_BUTTONS.map((btn) => (
          <button
            key={btn.label}
            onClick={() => fetchDebugData(btn.endpoint, btn.label)}
            disabled={debugLoading}
            className={`px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
              activeDebugTab === btn.label ? "bg-plum text-white" : "bg-slate/10 text-ink hover:bg-slate/20"
            } disabled:opacity-50`}
          >
            {btn.description}
          </button>
        ))}
      </div>

      {debugLoading && (
        <div className="bg-slate/5 rounded-lg p-4 text-center text-slate">Loading...</div>
      )}

      {debugError && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
          <strong>Error:</strong> {debugError}
        </div>
      )}

      {debugData && !debugLoading && (
        <div className="bg-slate/5 rounded-lg overflow-hidden">
          <div className="bg-slate/10 px-4 py-2 flex items-center justify-between">
            <span className="text-sm font-medium text-ink">{activeDebugTab.toUpperCase()} Response</span>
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
  );
}
