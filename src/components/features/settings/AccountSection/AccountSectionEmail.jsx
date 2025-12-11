"use client";

import { SettingsField } from "../components";

export default function AccountSectionEmail({ email, onResetPassword, resetStatus }) {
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
