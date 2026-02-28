"use client";

import { useState, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { SideNavLayout } from "@/components/layout";
import { createClient } from "@/services/database/client";
import { useUser } from "@/hooks";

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
const BrandKitSection = dynamic(
  () => import("./BrandKitSection").then((m) => m.BrandKitSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const AssetsSection = dynamic(
  () => import("./AssetsSection").then((m) => m.AssetsSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);

export default function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeSection, setActiveSection] = useState("account");
  const [resetStatus, setResetStatus] = useState(null);

  // User data from hook
  const { user, loading, isOAuthUser, userName } = useUser();

  // Switch to specific tab based on URL params
  useEffect(() => {
    const tab = searchParams.get("tab");
    const integration = searchParams.get("integration");
    
    if (tab && ["account", "brand-kit", "assets", "integrations", "billing"].includes(tab)) {
      setActiveSection(tab);
    } else if (integration) {
      // Legacy: switch to integrations when returning from OAuth callback
      setActiveSection("integrations");
    }
  }, [searchParams]);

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


  const switchTab = (tab) => {
    setActiveSection(tab);
    const url = tab === "account" ? "/settings" : `/settings?tab=${tab}`;
    window.history.replaceState(null, "", url);
  };

  const navItems = [
    { label: "Account", section: "account", onClick: () => switchTab("account") },
    { label: "Brand Kit", section: "brand-kit", onClick: () => switchTab("brand-kit") },
    { label: "Assets", section: "assets", onClick: () => switchTab("assets") },
    { label: "Integrations", section: "integrations", onClick: () => switchTab("integrations") },
    { label: "Billing", section: "billing", onClick: () => switchTab("billing") },
    { label: "Team", section: "team", comingSoon: true },
  ];

  return (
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

      {activeSection === "brand-kit" && <BrandKitSection />}

      {activeSection === "assets" && <AssetsSection />}

      {activeSection === "integrations" && <IntegrationsSection />}

      {activeSection === "billing" && <BillingSection />}
    </SideNavLayout>
  );
}
