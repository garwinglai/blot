"use client";

import { useDesktopNotification } from "@/hooks";

// Per-device toggle for browser desktop notifications. Distinct from the email
// preferences above — this state lives in localStorage + the browser permission,
// not the email_preferences DB, because it's specific to this browser.
export default function DesktopNotificationToggle() {
  const { supported, permission, enabled, setEnabled } = useDesktopNotification();

  const on = enabled && permission === "granted";
  const blocked = permission === "denied";

  let note = "Get a notification when Blot replies and you're on another tab or app";
  if (!supported) note = "This browser doesn't support desktop notifications";
  else if (blocked) note = "Blocked. Allow notifications for this site in your browser settings";

  return (
    <div className="mt-10">
      <h2 className="text-lg font-medium text-ink">Desktop notifications</h2>
      <p className="text-sm text-slate mb-6">Notifications on this device</p>
      <div className="flex items-center justify-between py-3 border-b border-silver/30">
        <div>
          <p className="text-sm font-medium text-ink">Reply alerts</p>
          <p className="text-xs text-slate mt-0.5">{note}</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          disabled={!supported || blocked}
          onClick={() => setEnabled(!enabled)}
          className={`relative w-10 h-5 rounded-full transition-colors shrink-0 ml-4 ${
            on ? "bg-apricot" : "bg-silver"
          } ${!supported || blocked ? "opacity-50 cursor-not-allowed" : ""}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
              on ? "translate-x-5" : "translate-x-0"
            }`}
          />
        </button>
      </div>
    </div>
  );
}
