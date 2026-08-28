"use client";

import { useEmailPreferences } from "@/hooks/settings/useEmailPreferences";
import DesktopNotificationToggle from "./DesktopNotificationToggle";

const CATEGORIES = [
  { key: "account_issues", label: "Account issues", description: "Token expiration and account restrictions" },
  { key: "ad_rejections", label: "Ad rejections", description: "When Meta rejects an ad during review" },
  { key: "performance_alerts", label: "Performance alerts", description: "Campaign health checks and spend cap warnings" },
  { key: "action_recommendations", label: "Action recommendations", description: "Budget, creative, and targeting suggestions" },
];

export default function NotificationsSection() {
  const { preferences, loading, updatePreference } = useEmailPreferences();

  // ⚠️ THE CATEGORY LIST IS A CONSTANT IN THIS FILE AND IT WAS HIDDEN ANYWAY.
  // "Loading..." replaced the heading and all four rows while the fetch ran,
  // even though the only unknown is which way each switch is thrown. The list
  // paints immediately; the switches sit inert until their state arrives, so
  // nothing can be toggled against a value that has not loaded yet.
  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Email notifications</h2>
      <p className="text-sm text-slate mb-6">Choose which events send you an email</p>
      <div className="space-y-1">
        {CATEGORIES.map(({ key, label, description }) => (
          <div key={key} className="flex items-center justify-between py-3 border-b border-silver/30">
            <div>
              <p className="text-sm font-medium text-ink">{label}</p>
              <p className="text-xs text-slate mt-0.5">{description}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={loading ? false : preferences[key]}
              aria-busy={loading || undefined}
              disabled={loading}
              onClick={() => updatePreference(key, !preferences[key])}
              className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ml-4 ${
                loading ? "bg-slate/15 animate-pulse" : preferences[key] ? "bg-apricot" : "bg-silver"
              }`}
            >
              {!loading && (
                <span
                  className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                    preferences[key] ? "translate-x-5" : "translate-x-0"
                  }`}
                />
              )}
            </button>
          </div>
        ))}
      </div>
      <DesktopNotificationToggle />
    </div>
  );
}
