"use client";

import { useCallback, useState } from "react";
import StrategistCardShell from "./StrategistCardShell";
import { useBusinessLogo } from "./useBusinessLogo";

/**
 * Catalog upgrade card — surfaced by the strategist when its
 * decision_context.recommendation.upgrade_paths includes connecting a Meta
 * product catalog (so Advantage+ Shopping Campaigns become viable).
 *
 * NOT a HARD gap. The plan ships fine without a catalog using Manual +
 * Advantage+ Audience. Connecting the catalog lets Meta auto-pick which
 * product to show each user with dynamic creative — typically 15-30%
 * better CPA for ecom DTC under $50k/mo spend.
 *
 * Two actions:
 *   - Connect catalog: opens Meta Commerce Manager OAuth deeplink in a new tab
 *   - Skip: persists `catalog_skipped = true` so we don't keep asking
 *
 * Save-as-default checkbox mirrors the choice into business_profiles.
 * campaign_defaults.catalog so future campaigns honor the same preference.
 */
export default function StrategistIntakeCatalog({
  request,
  conversationId,
  onSendMessage,
  disabled,
  embedded = false,
  onChange,
  initialValue,
}) {
  const logoUrl = useBusinessLogo();
  const [saveAsDefault, setSaveAsDefault] = useState(false);

  const buildPayload = useCallback((val) => ({
    card_type: "catalog",
    action: val?.action || "skip",
    save_as_default: saveAsDefault,
  }), [saveAsDefault]);

  return (
    <StrategistCardShell
      title="Connect your Meta product catalog?"
      subtitle={request?.reason || "Unlocks Advantage+ Shopping (typically better CPA)."}
      headerImage={logoUrl}
      conversationId={conversationId}
      onSendMessage={onSendMessage}
      disabled={disabled}
      buildPayload={buildPayload}
      embedded={embedded}
      onChange={onChange}
      initialValue={initialValue}
    >
      {(handleSelect, isLocked) => (
        <div className="flex flex-col gap-3">
          <p className="text-[12.5px] text-ink/75 leading-snug">
            Advantage+ Shopping Campaigns let Meta auto-pick which product to show each user with dynamic creative. Typically 15-30% better CPA for ecom DTC under $50k/month spend.
          </p>
          <label className="inline-flex items-center gap-2 text-[12px] text-ink/70">
            <input
              type="checkbox"
              checked={saveAsDefault}
              disabled={isLocked}
              onChange={(e) => setSaveAsDefault(e.target.checked)}
              className="w-3.5 h-3.5 rounded border-plum/30"
            />
            Remember this choice for future campaigns
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                window.open("https://business.facebook.com/commerce/", "_blank", "noopener,noreferrer");
                handleSelect({ action: "connect" });
              }}
              disabled={isLocked}
              className="px-3 py-2 rounded-lg bg-plum text-white text-[12.5px] font-medium hover:bg-plum/90 disabled:opacity-50"
            >
              Connect catalog
            </button>
            <button
              type="button"
              onClick={() => handleSelect({ action: "skip" })}
              disabled={isLocked}
              className="px-3 py-2 rounded-lg border border-plum/25 text-plum text-[12.5px] font-medium hover:bg-plum/5 disabled:opacity-50"
            >
              Skip
            </button>
          </div>
        </div>
      )}
    </StrategistCardShell>
  );
}
