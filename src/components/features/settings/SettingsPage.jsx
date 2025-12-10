"use client";

import { SideNavLayout } from "@/components/features/platform";

const SETTINGS_NAV = [
  { label: "Account", href: "/settings", section: "account" },
  { label: "Integrations", href: "/settings", section: "integrations" },
  { label: "Billing", href: "/settings", section: "billing" },
  { label: "Team", href: "/settings", section: "team", comingSoon: true },
];

export default function SettingsPage() {
  return (
    <SideNavLayout navItems={SETTINGS_NAV} title="Settings">
      <div className="py-8">
        <h2 className="text-2xl font-semibold text-ink mb-4">Account</h2>
        <p className="text-slate">Account settings coming soon.</p>
      </div>
    </SideNavLayout>
  );
}
