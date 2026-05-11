"use client";

import { useCallback } from "react";
import { ShieldExclamationIcon } from "@heroicons/react/24/outline";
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
 * When SAC already applies provisionally (e.g. Real Estate has HOUSING
 * regardless of sub_niche pick), the restrictions list renders ABOVE the
 * question so the user sees what's already locked in BEFORE picking. The
 * sub-niche may add another category (e.g. mortgage_financing adds CREDIT)
 * but the base SAC is committed the moment we know the industry.
 */
const SCOPE_LABELS = {
  audience: "Targeting",
  geo: "Location",
  demographics: "Demographics",
  creative: "Creative review",
  review: "Approval timing",
  approval: "Pre-launch",
  cost: "Cost expectations",
};

export default function StrategistIntakeSubNiche({
  request,
  conversationId,
  onSendMessage,
  disabled,
}) {
  const logoUrl = useBusinessLogo();
  const sacState = request?.prefill?.sac_state || null;
  const showRestrictions = sacState?.regime === "SPECIAL_AD_CATEGORY"
    && (sacState.restrictions?.length || 0) > 0;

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
    >
      {(handleSelect, isLocked) => (
        <div className="flex flex-col gap-3">
          {showRestrictions && (
            <div className="rounded-lg border border-amber-200/70 bg-amber-50/50 px-3 py-2.5">
              <div className="flex items-center gap-1.5 mb-1.5">
                <ShieldExclamationIcon className="w-4 h-4 text-amber-700 shrink-0" />
                <span className="text-[12px] font-semibold text-ink">
                  Meta {sacState.categories.join(" + ")} rules apply
                </span>
              </div>
              <p className="text-[11px] text-ink/65 leading-snug mb-2">
                Your industry triggers Meta&apos;s Special Ad Category rules. Some campaign options are restricted by Meta:
              </p>
              <ul className="flex flex-col gap-1">
                {sacState.restrictions.slice(0, 5).map((r, i) => (
                  <li key={i} className="text-[11px] text-ink/70 leading-snug flex gap-1.5">
                    <span className="text-amber-700/80 font-medium shrink-0">{SCOPE_LABELS[r.scope] || r.scope}:</span>
                    <span>{r.text}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <IntakeSubNicheCard
            industryLabel={request?.prefill?.industry_label || null}
            previousData={request?.prefill?.sub_niche || null}
            onSelect={handleSelect}
            disabled={isLocked}
          />
        </div>
      )}
    </StrategistCardShell>
  );
}
