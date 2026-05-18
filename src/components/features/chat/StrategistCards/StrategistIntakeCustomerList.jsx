"use client";

import { useCallback } from "react";
import StrategistCardShell from "./StrategistCardShell";
import { useBusinessLogo } from "./useBusinessLogo";
import IntakeCustomerListCard from "../IntakeQuestionBlock/IntakeCustomerListCard";

/**
 * Strategist wrapper around IntakeCustomerListCard.
 *
 * Customer-list pick drives two things downstream: past-customer exclusion
 * (so we don't waste budget on already-converted) AND seeding the audience
 * into Advantage+ Audience (so prospecting starts warm). Skippable.
 */
export default function StrategistIntakeCustomerList({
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
    // Inner card emits `listId` (not `id`) for picks, no id at all on skip.
    // Earlier wrappers looked for `val.id` and incorrectly flagged every
    // pick as skipped — fixed by reading `listId` first, with `id` fallback
    // for any future reshape.
    const id = val?.listId || val?.id || null;
    return {
      card_type: "customer_list",
      customer_list_id: id,
      skipped: !id,
      // When set, intake-submit mirrors the choice into business_profiles.campaign_defaults.audience
      // with behavior="use_default" so future conversations skip this card.
      // Skipped (cold prospecting) + save_as_default = save "cold_prospecting" as the default.
      save_as_default: val?.save_as_default === true,
    };
  }, []);

  return (
    <StrategistCardShell
      title="Pick a customer audience"
      subtitle={request?.reason || "Used to exclude past buyers and seed targeting."}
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
        <IntakeCustomerListCard
          previousData={request?.prefill?.customer_list || null}
          geo={request?.prefill?.geo || null}
          onSelect={handleSelect}
          // Forward args from inner card's skip path so save_as_default
          // flows through when the user skips with the checkbox checked.
          onSkip={(skipVal) => handleSelect({ id: null, ...(skipVal || {}) })}
          disabled={isLocked}
        />
      )}
    </StrategistCardShell>
  );
}
