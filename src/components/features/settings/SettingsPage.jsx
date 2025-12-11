"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { SideNavLayout } from "@/components/layout";
import { createClient } from "@/services/database/client";
import { useFigmaIntegration, useUser } from "@/hooks";

// Lazy load sections - only load what's needed
const AccountSection = dynamic(
  () => import("./AccountSection").then((m) => m.AccountSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const IntegrationsSection = dynamic(
  () => import("./IntegrationsSection").then((m) => m.IntegrationsSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const BillingSection = dynamic(
  () => import("./BillingSection").then((m) => m.BillingSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const FigmaFilePicker = dynamic(
  () => import("./FigmaFilePicker").then((m) => m.FigmaFilePicker),
  { ssr: false }
);
const DisconnectModal = dynamic(
  () => import("./DisconnectModal").then((m) => m.DisconnectModal),
  { ssr: false }
);

export default function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeSection, setActiveSection] = useState("account");
  const [resetStatus, setResetStatus] = useState(null);

  // User data from hook
  const { user, loading, isOAuthUser, userName } = useUser();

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

    if (figmaStatus === "connected") {
      setShowFilePicker(true);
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

      setResetStatus(error ? "error" : "sent");
      if (error) console.error("Password reset error:", error);
    } catch (err) {
      console.error("Unexpected error:", err);
      setResetStatus("error");
    }
  };

  const handleDisconnect = async (providers) => {
    setDisconnecting(true);
    try {
      const response = await fetch("/api/integrations/figma/disconnect", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ providers }),
      });

      if (!response.ok) throw new Error("Failed to disconnect");
      await figma.refetch();
    } finally {
      setDisconnecting(false);
    }
  };

  const connectedIntegrations = figma.isConnected ? [{ provider: "figma" }] : [];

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
          <AccountSection
            user={user}
            loading={loading}
            isOAuthUser={isOAuthUser}
            userName={userName}
            onResetPassword={handleResetPassword}
            resetStatus={resetStatus}
            onLogout={handleLogout}
          />
        )}

        {activeSection === "integrations" && (
          <IntegrationsSection
            figma={figma}
            onFigmaConnect={() => figma.connect()}
            onFigmaSync={() => setShowFilePicker(true)}
            connectedIntegrations={connectedIntegrations}
            onShowDisconnectModal={() => setShowDisconnectModal(true)}
          />
        )}

        {activeSection === "billing" && <BillingSection />}
      </SideNavLayout>

      <FigmaFilePicker
        isOpen={showFilePicker}
        onClose={() => setShowFilePicker(false)}
        syncing={figma.syncing}
        onSync={figma.syncFile}
        selectedFileName={figma.selectedFile}
        error={figma.error}
      />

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
