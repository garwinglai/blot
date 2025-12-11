"use client";

import { SettingsField } from "../components";

export default function BillingSection() {
  return (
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
  );
}
