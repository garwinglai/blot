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
const NotificationsSection = dynamic(
  () => import("./NotificationsSection").then((m) => m.NotificationsSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const DefaultsSection = dynamic(
  () => import("./DefaultsSection").then((m) => m.DefaultsSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);
const BrandKitSection = dynamic(
  () => import("./BrandKitSection").then((m) => m.BrandKitSection),
  { loading: () => <div className="py-8 text-slate">Loading...</div> }
);

export default function SettingsPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeSection, setActiveSection] = useState("account");
  const [defaultsSubSection, setDefaultsSubSection] = useState("audience");
  const [resetStatus, setResetStatus] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // User data from hook
  const { user, loading, isOAuthUser, userName } = useUser();

  // Switch to specific tab based on URL params
  useEffect(() => {
    const tab = searchParams.get("tab");
    const section = searchParams.get("section");
    const integration = searchParams.get("integration");

    if (tab && ["account", "integrations", "defaults", "brandkit", "notifications", "billing"].includes(tab)) {
      setActiveSection(tab);
    } else if (integration) {
      // Legacy: switch to integrations when returning from OAuth callback
      setActiveSection("integrations");
    }
    if (section && ["audience", "pixel", "ad_region"].includes(section)) {
      setDefaultsSubSection(section);
    }
  }, [searchParams]);

  const handleLogout = async () => {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const handleDeleteAccount = async () => {
    setDeleteLoading(true);
    try {
      const res = await fetch("/api/account/delete", { method: "DELETE" });
      if (res.ok) {
        router.push("/");
        router.refresh();
        return; // Keep modal open + loading until redirect completes
      }
    } catch (err) {
      console.error("Delete account error:", err);
    }
    setDeleteLoading(false);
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

  const switchDefaultsSection = (section) => {
    setDefaultsSubSection(section);
    const url = `/settings?tab=defaults&section=${section}`;
    window.history.replaceState(null, "", url);
  };

  const navItems = [
    { label: "Account", section: "account", onClick: () => switchTab("account") },
    { label: "Ad Defaults", section: "defaults", onClick: () => switchTab("defaults") },
    { label: "Billing", section: "billing", onClick: () => switchTab("billing") },
    { label: "Brand kit", section: "brandkit", onClick: () => switchTab("brandkit") },
    { label: "Integrations", section: "integrations", onClick: () => switchTab("integrations") },
    { label: "Notifications", section: "notifications", onClick: () => switchTab("notifications") },
    { label: "Team", section: "team", comingSoon: true },
  ];

  return (
    <SideNavLayout navItems={navItems} activeSection={activeSection}>
      {activeSection === "account" && (
        <AccountSection
          user={user}
          loading={loading}
          isOAuthUser={isOAuthUser}
          userName={userName}
          onResetPassword={handleResetPassword}
          resetStatus={resetStatus}
          onLogout={handleLogout}
          onDeleteAccount={handleDeleteAccount}
          deleteLoading={deleteLoading}
        />
      )}

      {activeSection === "integrations" && <IntegrationsSection />}

      {activeSection === "defaults" && (
        <DefaultsSection
          initialSection={defaultsSubSection}
          onSectionChange={switchDefaultsSection}
          onSwitchTab={switchTab}
        />
      )}

      {activeSection === "brandkit" && <BrandKitSection />}

      {activeSection === "notifications" && <NotificationsSection />}

      {activeSection === "billing" && <BillingSection />}
    </SideNavLayout>
  );
}
