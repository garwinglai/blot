"use client";

import { GoogleIcon } from "@/components/ui";
import { SettingsField } from "../components";

export default function AccountSectionOAuth({ name, email }) {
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
