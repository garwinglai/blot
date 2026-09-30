"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AccountSection } from "@/components/features/settings/AccountSection";
import { BillingSection } from "@/components/features/settings/BillingSection";
import { NotificationsSection } from "@/components/features/settings/NotificationsSection";
import { SchedulerSection } from "@/components/features/settings/SchedulerSection";
import { IntegrationsSection } from "@/components/features/settings/IntegrationsSection";
import { AudiencesSection } from "@/components/features/settings/AudiencesSection";
import { FEATURE } from "@/lib/tutorial/tutorialSteps";
import { createClient } from "@/services/database/client";
import { signOutUser } from "@/lib/auth/signOut";
import { useUser } from "@/hooks";
import { useWorkspace } from "@/contexts/WorkspaceContext";

// Settings lives as a panel on the single home surface (no standalone /settings
// page). The active tab is carried in panel data (?panel=settings&tab=…), so
// deep links, OAuth callbacks, and the Stripe billing return all land on the
// right tab. Switching tabs re-opens the panel with new data, which keeps the
// URL in sync via WorkspaceContext.syncUrl.
//
// Integrations was its own panel until 2026-09-14. `?panel=integrations` and
// openPanel("integrations") still land on its tab, rewritten by WorkspaceContext's
// resolvePanel. `feature` is the tutorial lock a tab answers to.
const TABS = [
  { id: "account", label: "Account" },
  { id: "billing", label: "Billing" },
  { id: "scheduler", label: "Auto Agent" },
  { id: "notifications", label: "Notifications" },
  { id: "integrations", label: "Integrations", feature: FEATURE.INTEGRATIONS },
  // Customer lists for Meta audiences. Was the brand kit's Audience tab until 2026-09-30.
  { id: "audiences", label: "Audiences", feature: FEATURE.INTEGRATIONS },
];

export default function SettingsPanel() {
  const router = useRouter();
  const { panelData, openPanel, isUnlocked } = useWorkspace();
  const { user, loading, isOAuthUser, userName } = useUser();
  const [resetStatus, setResetStatus] = useState(null);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [logoutLoading, setLogoutLoading] = useState(false);

  // A tab the welcome tutorial still holds shut is hidden, not shown as a click
  // that does nothing. The workspace refuses to open it either way.
  const tabs = TABS.filter((t) => !t.feature || isUnlocked(t.feature));
  const activeTab = tabs.some((t) => t.id === panelData.tab) ? panelData.tab : "account";
  const setTab = (tab) => openPanel("settings", { tab });

  const handleLogout = async () => {
    if (logoutLoading) return;
    setLogoutLoading(true);
    // Handles the redirect itself, as a full page load so none of this user's
    // cached data survives into the next session. Stay in loading until it lands.
    await signOutUser();
  };

  const handleDeleteAccount = async () => {
    setDeleteLoading(true);
    try {
      const res = await fetch("/api/account/delete", { method: "DELETE" });
      if (res.ok) {
        // The account is gone, so clear the dead session and leave on a full
        // page load rather than a client navigation carrying its caches along.
        await signOutUser();
        return; // keep modal open + loading until the redirect completes
      }
      // Deletion can be refused on purpose — the server stops rather than delete
      // an account whose subscription it couldn't end. Silently doing nothing
      // would read as a broken button.
      const data = await res.json().catch(() => ({}));
      alert(data.message || "Couldn't delete your account. Please try again.");
    } catch (err) {
      console.error("Delete account error:", err);
      alert("Couldn't delete your account. Please try again.");
    }
    setDeleteLoading(false);
  };

  const handleResetPassword = async () => {
    setResetStatus("loading");
    try {
      const supabase = createClient();
      const { data: { user: authUser } } = await supabase.auth.getUser();
      if (!authUser?.email) {
        setResetStatus("error");
        return;
      }
      const { error } = await supabase.auth.resetPasswordForEmail(authUser.email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/settings`,
      });
      setResetStatus(error ? "error" : "sent");
      if (error) console.error("Password reset error:", error);
    } catch (err) {
      console.error("Unexpected error:", err);
      setResetStatus("error");
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden">
      <div className="shrink-0 px-4 pt-4">
        <h2 className="text-lg font-semibold text-ink mb-3">Settings</h2>
        <div className="flex items-center gap-1 border-b border-slate/15">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-current={activeTab === t.id ? "page" : undefined}
              className={`px-3 py-2 text-[13px] font-medium border-b-2 -mb-px transition-colors ${
                activeTab === t.id
                  ? "border-ink text-ink"
                  : "border-transparent text-slate hover:text-ink"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-4">
        {activeTab === "account" && (
          <AccountSection
            user={user}
            loading={loading}
            isOAuthUser={isOAuthUser}
            userName={userName}
            onResetPassword={handleResetPassword}
            resetStatus={resetStatus}
            onLogout={handleLogout}
            logoutLoading={logoutLoading}
            onDeleteAccount={handleDeleteAccount}
            deleteLoading={deleteLoading}
            onGoToBilling={() => setTab("billing")}
          />
        )}
        {activeTab === "billing" && <BillingSection />}
        {activeTab === "scheduler" && <SchedulerSection />}
        {activeTab === "notifications" && <NotificationsSection />}
        {/* Mounts fresh on every visit to the tab, which is what makes its
            `mutate("user-integrations")` catch a connection revoked elsewhere. */}
        {activeTab === "integrations" && <IntegrationsSection />}
        {activeTab === "audiences" && <AudiencesSection />}
      </div>
    </div>
  );
}
