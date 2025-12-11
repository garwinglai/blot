"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { SideNavLayout } from "@/components/features/platform";
import { createClient } from "@/services/database/client";
import { useFigmaIntegration } from "@/hooks/useFigmaIntegration";
import { FigmaFilePicker } from "./FigmaFilePicker";
import { DisconnectModal } from "./DisconnectModal";

function GoogleIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

function SettingsField({ label, children }) {
  return (
    <div className="mb-2">
      <label className="block text-xs text-slate mb-1">{label}</label>
      <div className="bg-silver/30 rounded-md px-4 py-2 text-graphite">{children}</div>
    </div>
  );
}

function AccountSectionOAuth({ name, email }) {
  return (
    <div className="space-y-0">
      <div className="w-64">
        <SettingsField label="Name">
          <p className="text-slate">{name || "—"}</p>
        </SettingsField>
      </div>

      <div className="w-64">
        <SettingsField label="Email">
          <p className="text-slate">{email}</p>
        </SettingsField>
      </div>

      <div className="w-40">
        <SettingsField label="Sign in method">
          <div className="flex items-center gap-2">
            <GoogleIcon className="w-5 h-5" />
            <span className="text-slate">Google</span>
          </div>
        </SettingsField>
      </div>
    </div>
  );
}

// Animated border edges for connect button (same pattern as Google button)
const BUTTON_BORDER_EDGES = [
  { position: "top-0 left-0 right-0 h-px", animation: "animate-faq-shimmer", delay: 0, duration: 5 },
  { position: "top-0 right-0 bottom-0 w-px", animation: "animate-faq-shimmer-vertical", delay: 1.2, duration: 6 },
  { position: "bottom-0 left-0 right-0 h-px", animation: "animate-faq-shimmer-reverse", delay: 2.4, duration: 4 },
  { position: "top-0 left-0 bottom-0 w-px", animation: "animate-faq-shimmer-vertical-reverse", delay: 3.6, duration: 5 },
];

function AnimatedButtonBorder() {
  return (
    <div className="absolute inset-0 rounded-md overflow-hidden pointer-events-none">
      <div className="absolute inset-0 border border-grape/40 rounded-md" />
      {BUTTON_BORDER_EDGES.map((edge, i) => (
        <div key={i} className={`absolute ${edge.position} bg-grape/40 overflow-hidden`}>
          <div
            className={`absolute inset-0 bg-apricot ${edge.animation}`}
            style={{ animationDelay: `${edge.delay}s`, animationDuration: `${edge.duration}s` }}
          />
        </div>
      ))}
    </div>
  );
}

function AnimatedCardBorder() {
  return (
    <div className="absolute inset-0 rounded-md overflow-hidden pointer-events-none">
      <div className="absolute inset-0 border border-grape/40 rounded-md" />
      {BUTTON_BORDER_EDGES.map((edge, i) => (
        <div key={i} className={`absolute ${edge.position} bg-grape/40 overflow-hidden`}>
          <div
            className={`absolute inset-0 bg-apricot ${edge.animation}`}
            style={{ animationDelay: `${edge.delay}s`, animationDuration: `${edge.duration}s` }}
          />
        </div>
      ))}
    </div>
  );
}

function formatLastSynced(dateString) {
  if (!dateString) return null;
  const date = new Date(dateString);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
  const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

  if (diffMins < 1) return "Just now";
  if (diffMins < 60) return `${diffMins} min ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? "s" : ""} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? "s" : ""} ago`;
  return date.toLocaleDateString();
}

function SyncIcon({ className, spinning }) {
  return (
    <svg
      className={`${className} ${spinning ? "animate-spin" : ""}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
      <path d="M3 3v5h5" />
      <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
      <path d="M16 16h5v5" />
    </svg>
  );
}

function IntegrationCard({ name, description, logoSrc, status, onConnect, onSync, selectedFile, lastSynced, syncing, note }) {
  const isComingSoon = status === "coming_soon";
  const isConnected = status === "connected";

  return (
    <div className={`relative rounded-md p-4 ${
      isComingSoon ? "bg-silver/30 opacity-50" :
      isConnected ? "" : "border border-slate/30"
    }`}>
      {isConnected && <AnimatedCardBorder />}

      <div className="relative flex items-center gap-3">
        <img
          src={logoSrc}
          alt={`${name} logo`}
          className="w-10 h-10 object-contain"
        />
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-medium text-ink">{name}</h3>
          {isComingSoon && (
            <span className="text-xs text-slate">Coming soon</span>
          )}
          {isConnected && selectedFile && (
            <p className="text-xs text-slate truncate">Connected to: {selectedFile}</p>
          )}
          {isConnected && lastSynced && (
            <p className="text-xs text-slate/70">Synced {formatLastSynced(lastSynced)}</p>
          )}
        </div>

        {/* Sync icon aligned with logo/name */}
        {isConnected && (
          <button
            onClick={onSync}
            disabled={syncing}
            className="p-1.5 rounded-md hover:bg-ink/10 transition-colors disabled:opacity-50"
            title={syncing ? "Syncing..." : "Re-sync"}
          >
            <SyncIcon className="w-4 h-4 text-ink" spinning={syncing} />
          </button>
        )}
      </div>

      {/* Description - always show */}
      <p className="relative text-xs text-slate mt-2">{description}</p>

      {/* Note for not-connected state */}
      {!isComingSoon && !isConnected && note && (
        <p className="relative text-xs text-slate/70 mt-2 leading-relaxed">{note}</p>
      )}

      {/* Connect button for available */}
      {!isComingSoon && !isConnected && (
        <div className="relative mt-3">
          <AnimatedButtonBorder />
          <button
            onClick={onConnect}
            className="relative w-full px-3 py-1.5 text-sm text-ink rounded-md hover:bg-ink/5 transition-colors"
          >
            Connect
          </button>
        </div>
      )}
    </div>
  );
}

function AccountSectionEmail({ email, onResetPassword, resetStatus }) {
  return (
    <div className="space-y-0">
      <div className="w-64">
        <SettingsField label="Email">
          <p className="text-slate">{email}</p>
        </SettingsField>
      </div>

      <div className="w-64">
        <SettingsField label="Password">
          <p className="text-slate tracking-widest">••••••••</p>
        </SettingsField>
      </div>

      {/* Reset password action - outside the tile */}
      <div className="pt-1">
        {resetStatus === "sent" ? (
          <p className="text-sm text-slate">Reset link sent to your email</p>
        ) : resetStatus === "error" ? (
          <p className="text-sm text-red-500">Failed to send reset link</p>
        ) : (
          <button
            onClick={onResetPassword}
            disabled={resetStatus === "loading"}
            className="text-sm text-apricot hover:underline disabled:opacity-50"
          >
            {resetStatus === "loading" ? "Sending..." : "Reset password"}
          </button>
        )}
      </div>
    </div>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeSection, setActiveSection] = useState("account");
  const [resetStatus, setResetStatus] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  // Figma integration
  const figma = useFigmaIntegration();
  const [showFilePicker, setShowFilePicker] = useState(false);
  const [showDisconnectModal, setShowDisconnectModal] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  // Handle URL params (for OAuth callback)
  useEffect(() => {
    const tab = searchParams.get("tab");
    const figmaStatus = searchParams.get("figma");

    if (tab === "integrations") {
      setActiveSection("integrations");
    }

    // If Figma just connected via URL redirect (fallback)
    if (figmaStatus === "connected") {
      setShowFilePicker(true);
      // Clean URL
      router.replace("/settings?tab=integrations", { scroll: false });
    }
  }, [searchParams, router]);

  // Handle Figma just connected via postMessage
  useEffect(() => {
    if (figma.justConnected) {
      setShowFilePicker(true);
      figma.clearJustConnected();
    }
  }, [figma.justConnected]);

  // Fetch user data on mount
  useEffect(() => {
    const fetchUser = async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      setUser(user);
      setLoading(false);
    };
    fetchUser();
  }, []);

  // Determine if user signed in via OAuth (Google) or Email/Password
  const isOAuthUser = user?.app_metadata?.provider === "google" ||
    user?.identities?.some(id => id.provider === "google");

  // Get user's display name from metadata
  const userName = user?.user_metadata?.full_name || user?.user_metadata?.name || null;

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const handleResetPassword = async () => {
    setResetStatus("loading");
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (!user?.email) {
        setResetStatus("error");
        return;
      }

      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/settings`,
      });

      if (error) {
        console.error("Password reset error:", error);
        setResetStatus("error");
      } else {
        setResetStatus("sent");
      }
    } catch (err) {
      console.error("Unexpected error:", err);
      setResetStatus("error");
    }
  };

  const handleFigmaConnect = () => {
    figma.connect();
  };

  const handleFigmaSync = () => {
    setShowFilePicker(true);
  };

  const handleDisconnect = async (providers) => {
    setDisconnecting(true);
    try {
      const response = await fetch("/api/integrations/figma/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers }),
      });

      if (!response.ok) {
        throw new Error("Failed to disconnect");
      }

      // Refetch integration status
      await figma.refetch();
    } finally {
      setDisconnecting(false);
    }
  };

  // Build connected integrations list for disconnect modal
  const connectedIntegrations = [];
  if (figma.isConnected) {
    connectedIntegrations.push({ provider: "figma" });
  }

  const navItems = [
    { label: "Account", section: "account", onClick: () => setActiveSection("account") },
    { label: "Integrations", section: "integrations", onClick: () => setActiveSection("integrations") },
    { label: "Billing", section: "billing", onClick: () => setActiveSection("billing") },
    { label: "Team", section: "team", comingSoon: true },
  ];

  return (
    <>
      <SideNavLayout navItems={navItems} title="Settings" activeSection={activeSection}>
        {activeSection === "account" && (
          <div>
            <h2 className="text-lg font-medium text-ink">Hey, it's you!</h2>
            <p className="text-sm text-slate mb-4">Your account at a glance</p>

            {loading ? (
              <p className="text-slate">Loading...</p>
            ) : isOAuthUser ? (
              <AccountSectionOAuth name={userName} email={user?.email} />
            ) : (
              <AccountSectionEmail
                email={user?.email}
                onResetPassword={handleResetPassword}
                resetStatus={resetStatus}
              />
            )}

            {/* Sign Out */}
            <div className="pt-8">
              <button
                onClick={handleLogout}
                className="px-4 py-2 rounded-md bg-apricot text-paper hover:bg-apricot/80 transition-colors"
              >
                Sign out
              </button>
            </div>
          </div>
        )}

        {activeSection === "integrations" && (
          <div>
            <h2 className="text-lg font-medium text-ink">Blot's friends.</h2>
            <p className="text-sm text-slate mb-6">Connect with the tools you use</p>

            {/* Connected or Available */}
            {figma.isConnected ? (
              <div className="mb-8">
                <p className="text-xs text-slate mb-3 uppercase tracking-wide">Connected</p>
                <div className="grid grid-cols-2 gap-3">
                  <IntegrationCard
                    name="Figma"
                    description="Extract colors, typography, and brand insights. Saves to your Brand Kit."
                    logoSrc="/integrations/colour/figma_colour.png"
                    status="connected"
                    onSync={handleFigmaSync}
                    selectedFile={figma.selectedFile}
                    lastSynced={figma.lastSynced}
                    syncing={figma.syncing}
                  />
                </div>
              </div>
            ) : (
              <div className="mb-8">
                <p className="text-xs text-slate mb-3 uppercase tracking-wide">Available</p>
                <div className="grid grid-cols-2 gap-3">
                  <IntegrationCard
                    name="Figma"
                    description="Extract colors, typography, and brand insights. Saves to your Brand Kit."
                    logoSrc="/integrations/colour/figma_colour.png"
                    status="available"
                    onConnect={handleFigmaConnect}
                  />
                </div>
              </div>
            )}

            {/* Coming Soon */}
            <div>
              <p className="text-xs text-slate mb-3 uppercase tracking-wide">Coming Soon</p>
              <div className="grid grid-cols-2 gap-3">
                <IntegrationCard
                  name="Meta Ads"
                  description="Analyze campaigns and optimize spend"
                  logoSrc="/integrations/greyscale/meta_greyscale.png"
                  status="coming_soon"
                />
                <IntegrationCard
                  name="Google Ads"
                  description="Track performance and conversions"
                  logoSrc="/integrations/greyscale/google_greyscale.png"
                  status="coming_soon"
                />
                <IntegrationCard
                  name="LinkedIn"
                  description="Organic posts and ad campaigns"
                  logoSrc="/integrations/greyscale/linkedin_greyscale.png"
                  status="coming_soon"
                />
                <IntegrationCard
                  name="X"
                  description="Organic posts and engagement"
                  logoSrc="/integrations/greyscale/twitter_greyscale.png"
                  status="coming_soon"
                />
              </div>
            </div>

            {/* Disconnect link - only show if there are connected integrations */}
            {connectedIntegrations.length > 0 && (
              <div className="mt-8 pt-4 border-t border-silver/30">
                <button
                  onClick={() => setShowDisconnectModal(true)}
                  className="text-sm text-apricot hover:text-apricot/80 transition-colors"
                >
                  Disconnect an account
                </button>
              </div>
            )}
          </div>
        )}

        {activeSection === "billing" && (
          <div>
            <h2 className="text-lg font-medium text-ink">Your tab? Zero.</h2>
            <p className="text-sm text-slate mb-4">Early bird perks</p>

            {/* Current Plan */}
            <div className="w-48">
              <SettingsField label="Current plan">
                <div className="flex items-center gap-2">
                  <span className="text-slate">Early Access</span>
                  <span className="bg-grape/70 text-paper text-xs px-2 py-0.5 rounded-md">Free</span>
                </div>
              </SettingsField>
            </div>

            {/* Payment Details - greyed out */}
            <div className="opacity-40 mt-6">
              <p className="text-xs text-slate mb-2 uppercase tracking-wide">Payment details</p>

              <div className="w-64">
                <SettingsField label="Card number">
                  <p className="text-silver">—</p>
                </SettingsField>
              </div>

              <div className="w-64 flex gap-2">
                <div className="flex-1">
                  <SettingsField label="Expiration">
                    <p className="text-silver">—</p>
                  </SettingsField>
                </div>
                <div className="w-20">
                  <SettingsField label="CVV">
                    <p className="text-silver">—</p>
                  </SettingsField>
                </div>
              </div>

              <div className="w-28">
                <SettingsField label="Billing ZIP">
                  <p className="text-silver">—</p>
                </SettingsField>
              </div>
            </div>

            {/* Friendly note */}
            <div className="text-sm text-slate mt-10 space-y-4">
              <p>You're on Early Access — completely free while we're building this phase.</p>
              <p>And you'll always have special perks for being an early adopter (we'll share more on that in the future).</p>
            </div>
          </div>
        )}
      </SideNavLayout>

      {/* Figma File Picker Modal */}
      <FigmaFilePicker
        isOpen={showFilePicker}
        onClose={() => setShowFilePicker(false)}
        syncing={figma.syncing}
        onSync={figma.syncFile}
        selectedFileName={figma.selectedFile}
        error={figma.error}
      />

      {/* Disconnect Modal */}
      <DisconnectModal
        isOpen={showDisconnectModal}
        onClose={() => setShowDisconnectModal(false)}
        integrations={connectedIntegrations}
        onDisconnect={handleDisconnect}
        disconnecting={disconnecting}
      />
    </>
  );
}
