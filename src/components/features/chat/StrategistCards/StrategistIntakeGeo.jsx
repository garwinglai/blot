"use client";

import { useCallback } from "react";
import StrategistCardShell from "./StrategistCardShell";
import { useBusinessLogo } from "./useBusinessLogo";
import IntakeGeoCard from "../IntakeQuestionBlock/IntakeGeoCard";

/**
 * Strategist wrapper around IntakeGeoCard.
 *
 * Inner card emits one of: nationwide / states / countries / local. We
 * normalize to { countries: [], regions: [] } shape (working_draft.user_inputs.geo_intent)
 * before saving.
 */
export default function StrategistIntakeGeo({
  request,
  conversationId,
  onSendMessage,
  disabled,
  // Embedded mode (currently unused; kept for prop-shape stability).
  embedded = false,
  onChange,
  initialValue,
}) {
  const logoUrl = useBusinessLogo();
  const buildPayload = useCallback((val) => {
    let countries = [];
    let regions = [];
    if (val?.type === "nationwide") {
      countries = val.country ? [val.country] : ["US"];
    } else if (val?.type === "states") {
      countries = ["US"];
      regions = (val.states || []).map((s) => `US-${s}`);
    } else if (val?.type === "countries") {
      countries = val.countries || [];
    } else if (val?.type === "local") {
      countries = ["US"];
      regions = val.address ? [val.address] : [];
    }
    return {
      card_type: "geo",
      countries,
      regions,
      geo_label: val?.label || null,
      // When set, intake-submit mirrors this geo into business_profiles.campaign_defaults.geo
      // with behavior="use_default" so future conversations skip the geo card.
      save_as_default: val?.save_as_default === true,
    };
  }, []);

  return (
    <StrategistCardShell
      title="Where should we run ads?"
      subtitle={request?.reason || "Defaults to US national. Narrow only if your product is regional."}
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
        <IntakeGeoCard
          previousData={request?.prefill?.geo || null}
          onSelect={handleSelect}
          disabled={isLocked}
        />
      )}
    </StrategistCardShell>
  );
}
