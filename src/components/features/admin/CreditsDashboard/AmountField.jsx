"use client";

import { Input } from "@/components/ui";
import { PLANS, REFERRAL_REWARD } from "@/lib/billing/creditConfig";

// Roughly: a taste, a month of Light, a month of Pro.
//
// ⚠️ DERIVED, NOT TYPED. These were [5000, 13000, 36000] and silently became a
// 10x over-grant the moment CREDITS_PER_USD moved 1000 -> 100 — the button still
// said "13,000" and would have handed out ten months of Light. A preset that
// names a plan has to READ the plan.
const ADD_PRESETS = [REFERRAL_REWARD, PLANS.light.monthlyGrant, PLANS.pro.monthlyGrant];

/**
 * Direction + amount for one credit adjustment.
 *
 * The amount is always typed as a POSITIVE number and `mode` carries the sign.
 * Removal used to work only by typing a minus, which meant the one destructive
 * action on this screen was reachable solely through a hint at the bottom of a
 * helper line — and the admin who owns the screen did not know it existed.
 */
export default function AmountField({ mode, onModeChange, amount, onAmountChange, purchased }) {
  const removing = mode === "remove";
  // Removing has exactly one preset worth offering, and it is the balance itself.
  // The add presets are grant-shaped numbers; against a real balance they are
  // almost always wrong, and every one of them would be clamped.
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
