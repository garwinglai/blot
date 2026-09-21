"use client";

import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import { SettingsDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";

/**
 * Ad set spending limits — the floor and ceiling on what a CAMPAIGN budget may
 * hand this ad set in a day.
 *
 * ⚠️ ONE SETTING, TWO NUMBERS, BECAUSE IT IS ONE DECISION. Ads Manager shows a
 * single "Ad set spending limits" row that opens to both, and it is right to:
 * a floor without a ceiling is half an answer, and two fields on the page made
 * the reader decide twice about the same ad set. Meta only accepts these while
 * the campaign holds the budget — under ad set budgets the amount itself is the
 * control, so this never appears there.
 *
 * Both are optional. Empty means Meta decides freely, which is the default and
 * usually the right one.
 */
export default function AdSetSpendLimitsEditor({ isOpen, onClose, adSet, onSave }) {
  const [min, setMin] = useSeedOnOpen(isOpen, dollars(adSet?.daily_min_spend_target_cents));
  const [max, setMax] = useSeedOnOpen(isOpen, dollars(adSet?.daily_spend_cap_cents));

  const minCents = cents(min);
  const maxCents = cents(max);
  const inverted = minCents != null && maxCents != null && minCents > maxCents;

  return (
    <SettingsDrawer
      isOpen={isOpen}
      onClose={onClose}
      title="Ad set spending limits"
      description="The least and the most the campaign may spend on this ad set in a day. Leave them empty and Meta moves the budget freely, which is what a campaign budget is for."
      onSave={() => onSave({ minCents, maxCents })}
      canSave={!inverted}
      saveLabel="Save limits"
    >
      <div className="space-y-3">
        <Amount
          id="adset-daily-min"
          label="Daily minimum"
          note="Keeps a test alive that Meta would otherwise starve. Meta may still spend less on a day it cannot deliver."
          value={min}
          onChange={setMin}
          autoFocus
        />
        <Amount
          id="adset-daily-max"
          label="Daily maximum"
          note="Stops one ad set eating the whole budget before the others have been read."
          value={max}
          onChange={setMax}
        />
      </div>

      {inverted && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-apricot-deep">
          The minimum is above the maximum, so there is no amount Meta could spend. Lower the minimum or raise the
          maximum.
        </p>
      )}
    </SettingsDrawer>
  );
}

function Amount({ id, label, note, value, onChange, autoFocus = false }) {
  return (
    <label className="block rounded-lg border border-hairline bg-card p-3">
      <span className="block text-[13.5px] font-medium text-ink">{label}</span>
      <span className="mt-0.5 block max-w-[46ch] text-[12px] leading-relaxed text-slate">{note}</span>
      <span className="mt-2 flex items-center gap-2 rounded-lg border border-hairline bg-paper px-3 py-2 focus-within:border-plum focus-within:ring-2 focus-within:ring-plum/30">
        <span className="text-[13.5px] text-slate">$</span>
        <input
          id={id}
          inputMode="decimal"
          value={value}
          placeholder="No limit"
          data-drawer-autofocus={autoFocus ? "" : undefined}
          onChange={(e) => onChange(e.target.value)}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] tabular-nums text-ink focus:outline-none"
        />
        <span className="shrink-0 text-[13.5px] text-slate">per day</span>
      </span>
    </label>
  );
}

const dollars = (c) => (Number(c) > 0 ? String(Math.round(c / 100)) : "");

// Empty is a real answer here — it means "no limit" — so it reads as null rather
// than zero, which Meta would take as a limit of nothing.
const cents = (text) => {
  const clean = String(text).replace(/[^0-9.]/g, "");
  if (!clean) return null;
  const n = Math.round(Number(clean) * 100);
  return Number.isFinite(n) && n > 0 ? n : null;
};
