"use client";

import { useCallback } from "react";
import StrategistCardShell from "./StrategistCardShell";
import { useBusinessLogo } from "./useBusinessLogo";
import IntakeSubNicheCard from "../IntakeQuestionBlock/IntakeSubNicheCard";

/**
 * Strategist wrapper around IntakeSubNicheCard.
 *
 * Sub-niche picks the regulated-industry compliance flag that determines the
 * Meta Special Ad Category Blot pushes. Only relevant for industries with a
 * subNiche definition (Finance, Legal, Mobile Apps, Automotive, Real Estate,
 * Nonprofit) — strategist gates surfacing this card via gapClassifier.
 *
 * The HOUSING / CREDIT / EMPLOYMENT restriction list is articulated by Blot
 * in chat above the card (LLM-written), not duplicated inside the card
 * itself. The card stays clean — question + options + Continue.
 */
export default function StrategistIntakeSubNiche({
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
    card_type: "sub_niche",
    sub_niche_id: val?.id || null,
  }), []);

  return (
    <StrategistCardShell
      title="Compliance check"
      subtitle={request?.reason || "Meta requires a category declaration for regulated products."}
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
        <IntakeSubNicheCard
          industryLabel={request?.prefill?.industry_label || null}
          previousData={request?.prefill?.sub_niche || null}
          onSelect={handleSelect}
          disabled={isLocked}
        />
      )}
    </StrategistCardShell>
  );
}
