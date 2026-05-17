"use client";

import { useCallback } from "react";
import StrategistCardShell from "./StrategistCardShell";
import { useBusinessLogo } from "./useBusinessLogo";
import IntakeMetaPixelCard from "../IntakeQuestionBlock/IntakeMetaPixelCard";

/**
 * Strategist wrapper around IntakeMetaPixelCard.
 *
 * The inner card fetches the user's pixel list itself (via useMetaPixels).
 * We just listen for onSelect/onSkip and persist the chosen pixel_id_choice
 * into working_draft.user_inputs.
 */
export default function StrategistIntakeMetaPixel({
  request,
  conversationId,
  onSendMessage,
  disabled,
  embedded = false,
  onChange,
  initialValue,
}) {
  const logoUrl = useBusinessLogo();
  const buildPayload = useCallback((val) => ({
    card_type: "meta_pixel",
    pixel_id: val?.id || null,
    skipped: !val?.id,
    // When set, intake-submit mirrors this pixel into business_profiles.campaign_defaults.pixel
    // with behavior="use_default" so future conversations skip the pixel card.
    save_as_default: val?.save_as_default === true,
  }), []);

  return (
    <StrategistCardShell
      title="Pick the pixel that tracks purchases"
      subtitle={request?.reason || "Meta uses your pixel to learn who's most likely to convert."}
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
        <IntakeMetaPixelCard
          previousData={request?.prefill?.pixel || null}
          onSelect={handleSelect}
          onSkip={() => handleSelect({ id: null })}
          disabled={isLocked}
        />
      )}
    </StrategistCardShell>
  );
}
