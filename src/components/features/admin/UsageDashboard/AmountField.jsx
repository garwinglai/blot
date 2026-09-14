"use client";

import { Input } from "@/components/ui";
import { PLANS, REFERRAL_REWARD } from "@/lib/billing/creditConfig";

// Roughly: a taste, a month of Light, a month of Pro.
// ⚠️ Read from creditConfig, never hardcoded. A typed number goes stale when the
// credit peg changes and over-grants.
const ADD_PRESETS = [REFERRAL_REWARD, PLANS.light.monthlyGrant, PLANS.pro.monthlyGrant];

/**
 * Direction + amount for one credit adjustment.
 *
 * The amount is always a positive number and `mode` carries the sign.
 */
export default function AmountField({ mode, onModeChange, amount, onAmountChange, purchased }) {
  const removing = mode === "remove";
  // Removing offers one preset, the balance itself. Grant-sized presets would
  // just be clamped.
  const presets = removing ? (purchased > 0 ? [purchased] : []) : ADD_PRESETS;

  return (
    <>
      <div className="flex gap-1 mb-4 p-1 rounded-lg bg-slate/10 w-fit">
        {[
          { id: "add", label: "Add" },
          { id: "remove", label: "Remove" },
        ].map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => onModeChange(m.id)}
            className={`px-4 py-1.5 text-sm rounded-md transition-colors ${
              mode === m.id ? "bg-cream text-ink shadow-sm" : "text-slate hover:text-ink"
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {presets.length > 0 && (
        <div className="flex gap-2 mb-3">
          {presets.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => onAmountChange(String(p))}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors ${
                amount.trim() === String(p)
                  ? "border-plum text-plum bg-plum/10"
                  : "border-slate/30 text-slate hover:text-ink"
              }`}
            >
              {removing ? `All ${p.toLocaleString()}` : p.toLocaleString()}
            </button>
          ))}
        </div>
      )}

      <Input
        label="Credits"
        type="number"
        min="1"
        value={amount}
        onChange={(e) => onAmountChange(e.target.value)}
        placeholder={removing ? String(Math.min(5000, purchased) || 1000) : "5000"}
        autoFocus
      />
    </>
  );
}
