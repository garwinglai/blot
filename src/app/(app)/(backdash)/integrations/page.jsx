"use client";

import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { openOAuthPopup } from "@/utils/oauth-popup";
import {
  CheckCircleIcon,
  XCircleIcon,
  ClockIcon,
  LinkIcon,
  WrenchScrewdriverIcon,
} from "@heroicons/react/24/outline";

export default function IntegrationsPage() {
  const [connectedIntegrations, setConnectedIntegrations] = useState({
    meta: false,
    instagram: false,
    x: false,
  });
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState({ type: '', text: '' });

  // MVP Integrations - X only
  const mvpIntegrations = [
    {
      id: "x",
      name: "X",
      logo: "/integrations/x.png",
      features: ["Tweet management", "Ad campaigns", "Analytics"],
      available: true,
    },
  ];

  // Launching Soon Integrations
  const launchingSoonIntegrations = [
    {
      id: "meta",
      name: "Meta",
      logo: "/integrations/meta.png",
      features: ["Post organic content", "Manage ad campaigns", "Analytics"],
      available: false,
    },
    {
      id: "instagram",
      name: "Instagram",
      logo: "/integrations/instagram.png",
      features: ["Post organic content", "Stories management", "Instagram ads"],
      available: false,
    },
    {
      id: "figma",
      name: "Figma",
      logo: "/integrations/figma.png",
      features: ["Import design assets", "Use designs in ad creation", "Sync brand elements"],
      available: false,
    },
  ];

  // In the Works Integrations
  const inTheWorksIntegrations = [
    {
      id: "tiktok",
      name: "TikTok",
      logo: "/integrations/tiktok.png",
      features: ["Video posts", "TikTok ads", "Trend insights"],
      available: false,
    },
    {
      id: "canva",
      name: "Canva",
      logo: "/integrations/canva.png",
      features: ["Design creation", "Template access", "Asset library"],
      available: false,
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      logo: "/integrations/linkedin.png",
      features: ["Professional posts", "LinkedIn ads", "Company pages"],
      available: false,
    },
    {
      id: "youtube",
      name: "YouTube",
      logo: "/integrations/youtube.png",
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

  if (loading) {
    return (
      <div className="p-8 max-w-7xl mx-auto">
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full pt-16 sm:pt-20 lg:pt-24">
      {/* Success/Error Message */}
      {message.text && (
        <div className={`mb-6 p-4 rounded-2xl border ${
          message.type === 'success'
            ? 'bg-accent/10 border-accent/20 text-accent-dark'
            : message.type === 'error'
            ? 'bg-brand-red/10 border-brand-red/20 text-brand-red-dark'
            : 'bg-primary/10 border-primary/20 text-primary'
        }`}>
          <p className="font-light">{message.text}</p>
        </div>
      )}

      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-light text-bg-dark tracking-tight mb-3">Integrations</h1>
        <p className="text-neutral-dark mb-4">
          Connect platforms to access the full benefit of Lumi's advertising and branding capabilities.
        </p>
        <ul className="text-sm text-neutral-dark font-light space-y-2">
          <li>
            • <span className="text-bg-dark">Secure connection:</span> all integrations use OAuth 2.0 and top industry protocols.
          </li>
          <li>
            • <span className="text-bg-dark">Data privacy:</span> we only ever request necessary permissions for your selected features.
          </li>
          <li>
            • <span className="text-bg-dark">Easy management:</span> connect or disconnect platforms anytime from this page.
          </li>
        </ul>
      </div>

      {/* Available Integrations */}
      <div className="mb-12">
        <div className="flex items-center gap-2 mb-6">
          <LinkIcon className="w-5 h-5 text-primary" />
          <h2 className="text-xl font-light text-bg-dark">
            Available integrations
          </h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {mvpIntegrations.map((integration) => {
            const isConnected = connectedIntegrations[integration.id];
            return (
              <div
                key={integration.id}
                className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6 hover:border-primary/30 hover:bg-white/80 transition-all duration-300"
              >
                <div className="flex items-start justify-between mb-4">
                  <div className="flex items-center gap-3">
                    <img
                      src={integration.logo}
                      alt={integration.name}
                      className="w-12 h-12 object-contain"
                    />
                    <div>
                      <h3 className="text-lg font-light text-bg-dark">
                        {integration.name}
                      </h3>
                      {isConnected ? (
                        <div className="flex items-center gap-1 text-accent">
                          <CheckCircleIcon className="w-4 h-4" />
                          <span className="text-sm font-light">Connected</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-neutral-dark/50">
                          <XCircleIcon className="w-4 h-4" />
                          <span className="text-sm font-light">Not Connected</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <div className="mb-4">
                  <h4 className="text-xs font-light text-bg-dark mb-2 tracking-wide">
                    Features:
                  </h4>
                  <ul className="space-y-1">
                    {integration.features.map((feature, idx) => (
                      <li key={idx} className="text-xs text-neutral-dark font-light flex items-center gap-2">
                        <span className="text-neutral-dark">•</span>
                        {feature}
                      </li>
                    ))}
                  </ul>
                </div>
                {isConnected ? (
                  <div className="flex gap-2">
                    <button className="flex-1 px-4 py-3 bg-accent/10 text-accent rounded-2xl font-light text-sm border border-accent/20 cursor-default">
                      Active
                    </button>
                    <button
                      onClick={() => handleDisconnect(integration.id)}
                      className="px-4 py-3 bg-white/80 text-brand-red rounded-2xl font-light text-sm border border-brand-red/20 hover:bg-brand-red/10 transition-all duration-300"
                    >
                      Disconnect
                    </button>
                  </div>
                ) : (
                  <button
                    onClick={() => handleConnect(integration.id)}
                    className="w-full px-4 py-3 bg-primary text-white rounded-2xl font-light text-sm hover:bg-primary-light transition-all duration-300"
                  >
                    Connect {integration.name}
                  </button>
                )}
              </div>
            );
            })}
          </div>
      </div>

      {/* Launching Soon Integrations */}
      {launchingSoonIntegrations.length > 0 && (
      <div className="mb-12">
        <div className="flex items-center gap-2 mb-6">
          <ClockIcon className="w-5 h-5 text-primary-light" />
          <h2 className="text-xl font-light text-bg-dark">Launching soon</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {launchingSoonIntegrations.map((integration) => (
            <div
              key={integration.id}
              className="bg-white/40 rounded-2xl border border-neutral-dark/10 p-6 opacity-75"
            >
              <div className="flex items-center gap-3 mb-4">
                <img
                  src={integration.logo}
                  alt={integration.name}
                  className="w-12 h-12 object-contain"
                />
                <div>
                  <h3 className="text-lg font-light text-bg-dark">
                    {integration.name}
                  </h3>
                  <div className="flex items-center gap-1 text-neutral-dark/50">
                    <XCircleIcon className="w-4 h-4" />
                    <span className="text-sm font-light">Not Connected</span>
                  </div>
                </div>
              </div>
              <div>
                <h4 className="text-xs font-light text-bg-dark mb-2 tracking-wide">
                  Planned Features:
                </h4>
                <ul className="space-y-1">
                  {integration.features.map((feature, idx) => (
                    <li key={idx} className="text-xs text-neutral-dark/70 font-light flex items-center gap-2">
                      <span className="text-neutral-dark/50">•</span>
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
      )}

      {/* In the Works Integrations */}
      {inTheWorksIntegrations.length > 0 && (
      <div>
        <div className="flex items-center gap-2 mb-6">
          <WrenchScrewdriverIcon className="w-5 h-5 text-neutral-dark/40" />
          <h2 className="text-xl font-light text-bg-dark">In the works</h2>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          {inTheWorksIntegrations.map((integration) => (
            <div
              key={integration.id}
              className="bg-white/40 rounded-2xl border border-neutral-dark/10 p-6 opacity-75"
            >
              <div className="flex items-center gap-3 mb-4">
                <img
                  src={integration.logo}
                  alt={integration.name}
                  className="w-12 h-12 object-contain"
                />
                <div>
                  <h3 className="text-lg font-light text-bg-dark">
                    {integration.name}
                  </h3>
                  <div className="flex items-center gap-1 text-neutral-dark/50">
                    <XCircleIcon className="w-4 h-4" />
                    <span className="text-sm font-light">Not Connected</span>
                  </div>
                </div>
              </div>
              <div>
                <h4 className="text-xs font-light text-bg-dark mb-2 tracking-wide">
                  Planned Features:
                </h4>
                <ul className="space-y-1">
                  {integration.features.map((feature, idx) => (
                    <li key={idx} className="text-xs text-neutral-dark/70 font-light flex items-center gap-2">
                      <span className="text-neutral-dark/50">•</span>
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ))}
        </div>
      </div>
      )}
    </div>
  );
}

