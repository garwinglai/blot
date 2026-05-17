"use client";

import { useCallback } from "react";
import StrategistCardShell from "./StrategistCardShell";
import { useBusinessLogo } from "./useBusinessLogo";
import IntakeProductPickerCard from "../IntakeQuestionBlock/IntakeProductPickerCard";

/**
 * Strategist wrapper around IntakeProductPickerCard.
 *
 * Path A's product picker collects product_type INSIDE the picker (gates v5
 * eligibility before the user spends more time). Path C collects product_type
 * on the dedicated product_pricing card (next gather step), so we hide the
 * type field here. Two reasons:
 *   - asking twice is friction
 *   - two save paths racing (PATCH /api/shopify/products vs the strategist
 *     intake-submit UPDATE) was clobbering the user's pricing-card pick.
 *     Single source of truth = the product_pricing card.
 *
 * The wrapper handles product list fetch + URL save (Path A logic), then
 * intercepts the final onSelect and persists the choice into working_draft
 * via /api/strategist/intake-submit (card_type=product_pick).
 *
 * Header thumbnail = the user's brand logo (assets row with is_logo=true).
 * Anchors the card visually to "your business" — same pattern other intake
 * cards use to surface their topic via image.
 */
export default function StrategistIntakeProductPicker({
  request,
  conversationId,
  onSendMessage,
  disabled,
  embedded = false,
  onChange,
  initialValue,
}) {
  const logoUrl = useBusinessLogo();

  // URL is collected on the product_pricing card now, not here. Pass only
  // the picked product's id; the API resolves to canonical DB UUID and
  // commits product_id_choice.
  const buildPayload = useCallback((val) => ({
    card_type: "product_pick",
    product_id: val?.id || null,
  }), []);

  return (
    <StrategistCardShell
      title="Pick a product"
      subtitle={request?.reason || "Tell me which product this campaign should drive sales for."}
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
        <IntakeProductPickerCard
          onSelect={handleSelect}
          disabled={isLocked}
          mentionedProductId={request?.product_id || null}
          selectedProductId={request?.prefill?.product?.id || null}
          previousUrl={null}
          showTypeField={false}
          showUrlField={false}
        />
      )}
    </StrategistCardShell>
  );
}
