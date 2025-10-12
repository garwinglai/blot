"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { createClient } from "@/utils/supabase/client";
import { openOAuthPopup } from "@/utils/oauth-popup";
import {
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  LinkIcon,
  MagnifyingGlassIcon,
} from "@heroicons/react/24/outline";

export default function IntegrationsPage() {
  const [connectedIntegrations, setConnectedIntegrations] = useState({
    meta: false,
    instagram: false,
    x: false,
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ type: '', text: '' });
  const [searchQuery, setSearchQuery] = useState('');

  // MVP Integrations - Meta, Instagram, and X
  const mvpIntegrations = [
    {
      id: "meta",
      name: "Meta",
      description: "Connect to Meta Business Suite for ads and organic posts",
      icon: "🔵", // Meta blue circle
      features: ["Post organic content", "Manage ad campaigns", "Analytics"],
      available: true,
    },
    {
      id: "instagram",
      name: "Instagram",
      description: "Manage Instagram posts, stories, and ad campaigns",
      icon: "📷", // Camera
      features: ["Post organic content", "Stories management", "Instagram ads"],
      available: true,
    },
    {
      id: "x",
      name: "X",
      description: "Post tweets and manage ad campaigns on X",
      icon: "𝕏", // X logo
      features: ["Tweet management", "Ad campaigns", "Analytics"],
      available: true,
    },
  ];

  // Coming Soon Integrations
  const comingSoonIntegrations = [
    {
      id: "canva",
      name: "Canva",
      description: "Create and edit designs directly from Lumi AI",
      icon: "🎨", // Art palette
      features: ["Design creation", "Template access", "Asset library"],
      available: false,
    },
    {
      id: "tiktok",
      name: "TikTok",
      description: "Manage TikTok content and advertising",
      icon: "🎵", // Musical note
      features: ["Video posts", "TikTok ads", "Trend insights"],
      available: false,
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      description: "Professional networking and B2B advertising",
      icon: "💼", // Briefcase
      features: ["Professional posts", "LinkedIn ads", "Company pages"],
      available: false,
    },
    {
      id: "pinterest",
      name: "Pinterest",
      description: "Visual discovery and advertising platform",
      icon: "📌", // Pin
      features: ["Pin management", "Board organization", "Pinterest ads"],
      available: false,
    },
    {
      id: "youtube",
      name: "YouTube",
      description: "Video content and advertising platform",
      icon: "▶️", // Play button
      features: ["Video uploads", "YouTube ads", "Channel management"],
      available: false,
    },
  ];

  // Load connected integrations (reusable function)
  const loadIntegrations = async () => {
    try {
      const supabase = createClient();
      const { data: integrations, error } = await supabase
        .from('user_integrations')
        .select('platform, is_active')
        .eq('is_active', true);
      
      if (error) throw error;

      const connected = {
        meta: false,
        instagram: false,
        x: false
      };
      
      integrations?.forEach(int => {
        connected[int.platform] = true;
      });
      
      setConnectedIntegrations(connected);
    } catch (error) {
      console.error('Error loading integrations:', error);
    } finally {
      setLoading(false);
    }
  };

  // Load on mount
  useEffect(() => {
    loadIntegrations();
  }, []);


  const handleConnect = (integrationId) => {
    // Open OAuth in popup (works for any platform)
    openOAuthPopup(integrationId, {
      onSuccess: (data) => {
        console.log('OAuth success:', data);
        setMessage({ 
          type: 'success', 
          text: `Successfully connected to ${integrationId.toUpperCase()}!` 
        });
        setTimeout(() => setMessage({ type: '', text: '' }), 5000);
        
        // Reload integrations
        loadIntegrations();
      },
      onError: (data) => {
        console.error('OAuth error:', data);
        const errorMessages = {
          'x_not_configured': 'X integration is not configured. Please contact support.',
          'invalid_state': 'Invalid session. Please try again.',
          'token_exchange_failed': 'Failed to connect. Please try again.',
          'oauth_access_denied': 'You denied access. Please try again if you want to connect.',
          'missing_params': 'Connection failed. Please try again.',
          'state_expired': 'Session expired. Please try again.',
          'profile_fetch_failed': 'Could not fetch profile. Please try again.',
          'save_failed': 'Failed to save connection. Please try again.',
          'callback_failed': 'Connection failed. Please try again.',
        };
        
        setMessage({ 
          type: 'error', 
          text: errorMessages[data.error] || 'Failed to connect. Please try again.' 
        });
        setTimeout(() => setMessage({ type: '', text: '' }), 5000);
      },
      onClose: () => {
        console.log('OAuth popup closed');
      }
    });
  };

  const handleDisconnect = async (integrationId) => {
    try {
      const supabase = createClient();
      
      // Soft delete - set is_active to false and record when
      const { error } = await supabase
        .from('user_integrations')
        .update({ 
          is_active: false,
          disconnected_at: new Date().toISOString()
        })
        .eq('platform', integrationId);
        
      if (error) throw error;

      setConnectedIntegrations((prev) => ({
        ...prev,
        [integrationId]: false,
      }));

      setMessage({ type: 'success', text: `Disconnected from ${integrationId.toUpperCase()}` });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    } catch (error) {
      console.error('Error disconnecting:', error);
      setMessage({ type: 'error', text: 'Failed to disconnect. Please try again.' });
      setTimeout(() => setMessage({ type: '', text: '' }), 3000);
    }
  };

  // Filter integrations based on search
  const filterIntegrations = (integrations) => {
    if (!searchQuery.trim()) return integrations;
    
    const query = searchQuery.toLowerCase();
    return integrations.filter(
      (int) =>
        int.name.toLowerCase().includes(query) ||
        int.description.toLowerCase().includes(query)
    );
  };

  const filteredMvpIntegrations = filterIntegrations(mvpIntegrations);
  const filteredComingSoonIntegrations = filterIntegrations(comingSoonIntegrations);

  if (loading) {
    return (
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full">
      {/* Success/Error Message */}
      {message.text && (
        <div className={`mb-6 p-4 rounded-lg border ${
          message.type === 'success' 
            ? 'bg-green-50 border-green-200 text-green-800'
            : message.type === 'error'
            ? 'bg-red-50 border-red-200 text-red-800'
            : 'bg-blue-50 border-blue-200 text-blue-800'
        }`}>
          <p className="font-medium">{message.text}</p>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Integrations</h1>
          <p className="text-gray-600 mt-2">
            Connect platforms to enable AI-powered content management and advertising
          </p>
        </div>
        <Link
          href="/campaigns/1"
          className="px-4 py-2 text-sm text-blue-600 hover:text-blue-700 border border-blue-600 rounded-lg hover:bg-blue-50 transition-colors"
        >
          ← Back to Campaigns
        </Link>
      </div>

      {/* Search Bar */}
      <div className="mb-6">
        <div className="relative">
          <MagnifyingGlassIcon className="w-5 h-5 text-gray-400 absolute left-3 top-1/2 transform -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search platforms..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
          />
        </div>
      </div>

      {/* Connected Integrations Status Banner */}
      <div className="bg-gradient-to-r from-blue-50 to-purple-50 rounded-xl border border-blue-200 p-6 mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold text-gray-900 mb-1">
              Integration Status
            </h3>
            <p className="text-gray-600">
              {Object.values(connectedIntegrations).filter(Boolean).length} of{" "}
              {mvpIntegrations.length} available integrations connected
            </p>
          </div>
          <div className="flex gap-4">
            {Object.values(connectedIntegrations).filter(Boolean).length ===
            mvpIntegrations.length ? (
              <CheckCircleIcon className="w-12 h-12 text-green-500" />
            ) : (
              <ClockIcon className="w-12 h-12 text-blue-500" />
            )}
          </div>
        </div>
      </div>

      {/* Available Integrations */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-4">
          <LinkIcon className="w-5 h-5 text-blue-600" />
          <h2 className="text-xl font-semibold text-gray-900">
            Available Integrations
          </h2>
        </div>
        {filteredMvpIntegrations.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl border border-gray-200">
            <p className="text-gray-500">No integrations found matching "{searchQuery}"</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {filteredMvpIntegrations.map((integration) => {
            const isConnected = connectedIntegrations[integration.id];
            return (
              <div
                key={integration.id}
                className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 hover:shadow-md transition-shadow"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <div className="text-4xl">{integration.icon}</div>
                    <div>
                      <h3 className="text-lg font-semibold text-gray-900">
                        {integration.name}
                      </h3>
                      {isConnected ? (
                        <div className="flex items-center gap-1 text-green-600">
                          <CheckCircleIcon className="w-4 h-4" />
                          <span className="text-sm font-medium">Connected</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-gray-400">
                          <XCircleIcon className="w-4 h-4" />
                          <span className="text-sm font-medium">Not Connected</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <p className="text-gray-600 text-sm mb-4">
                  {integration.description}
                </p>
                <div className="mb-4">
                  <h4 className="text-xs font-semibold text-gray-700 mb-2">
                    Features:
                  </h4>
                  <ul className="space-y-1">
                    {integration.features.map((feature, idx) => (
                      <li key={idx} className="text-xs text-gray-600 flex items-center gap-2">
                        <span className="text-green-500">✓</span>
                        {feature}
                      </li>
                    ))}
                  </ul>
                </div>
                {isConnected ? (
                  <div className="flex gap-2">
                    <button className="flex-1 px-4 py-2 bg-green-50 text-green-700 rounded-lg font-medium text-sm border border-green-200 cursor-default">
                      Active
                    </button>
                    <button
                      onClick={() => handleDisconnect(integration.id)}
                      className="px-4 py-2 bg-white text-red-600 rounded-lg font-medium text-sm border border-red-200 hover:bg-red-50 transition-colors"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => handleConnect(integration.id)}
                    className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg font-medium text-sm hover:bg-blue-700 transition-colors"
                  >
                    Connect {integration.name}
                  </button>
                )}
              </div>
            );
            })}
          </div>
        )}
      </div>

      {/* Coming Soon Integrations */}
      {filteredComingSoonIntegrations.length > 0 && (
      <div>
        <div className="flex items-center gap-2 mb-4">
          <ClockIcon className="w-5 h-5 text-purple-600" />
          <h2 className="text-xl font-semibold text-gray-900">Coming Soon</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredComingSoonIntegrations.map((integration) => (
            <div
              key={integration.id}
              className="bg-white rounded-xl shadow-sm border border-gray-200 p-6 opacity-75 relative overflow-hidden"
            >
              {/* Coming Soon Badge */}
              <div className="absolute top-3 right-3 bg-purple-100 text-purple-700 text-xs font-semibold px-3 py-1 rounded-full">
                Coming Soon
              </div>
              
              <div className="mb-3">
                <div className="text-4xl mb-2">{integration.icon}</div>
                <h3 className="text-lg font-semibold text-gray-900">
                  {integration.name}
                </h3>
              </div>
              <p className="text-gray-600 text-sm mb-4">
                {integration.description}
              </p>
              <div className="mb-4">
                <h4 className="text-xs font-semibold text-gray-700 mb-2">
                  Planned Features:
                </h4>
                <ul className="space-y-1">
                  {integration.features.map((feature, idx) => (
                    <li key={idx} className="text-xs text-gray-500 flex items-center gap-2">
                      <span className="text-gray-400">○</span>
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                disabled
                className="w-full px-4 py-2 bg-gray-100 text-gray-400 rounded-lg font-medium text-sm cursor-not-allowed"
              >
                Not Available Yet
              </button>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* Help Section */}
      <div className="mt-8 bg-blue-50 border border-blue-200 rounded-lg p-6">
        <h3 className="text-sm font-semibold text-blue-900 mb-3">
          🔐 How Integrations Work
        </h3>
        <ul className="text-sm text-blue-800 space-y-2">
          <li>
            • <strong>Secure Connection:</strong> All integrations use OAuth 2.0 for secure authentication
          </li>
          <li>
            • <strong>Data Privacy:</strong> We only request necessary permissions for your selected features
          </li>
          <li>
            • <strong>Easy Management:</strong> Connect or disconnect platforms anytime from this page
          </li>
          <li>
            • <strong>AI-Powered:</strong> Once connected, our AI can manage content and campaigns on your behalf
          </li>
        </ul>
      </div>
    </div>
  );
}

