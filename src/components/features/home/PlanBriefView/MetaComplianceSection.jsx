"use client";

import { useMemo } from "react";
import { ExclamationTriangleIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { getIndustryByLabel, resolveMetaSpecialCategories } from "@/playbooks/industriesMeta";

/**
 * Meta compliance checklist — rendered on the plan brief before launch.
 *
 * Three states:
 *  1. Industry missing → hard block; show CTA to fix, disable acknowledgement.
 *  2. Industry has special_ad_categories or restricted flags → show full
 *     compliance surface (categories that will be declared, what restrictions
 *     apply, acknowledgement checkbox).
 *  3. Industry is plain → light positive confirmation ("standard delivery, no
 *     special category") and no checkbox — nothing to acknowledge.
 *
 * The launch button in PlanFooter reads the `onAckChange(true)` signal and
 * stays disabled until it flips true. Ephemeral session state — refreshing
 * the page re-shows the checkbox, which is the right safety default for a
 * compliance gate.
 */
export default function MetaComplianceSection({
  industryLabel,
  subNicheId,
  acknowledged,
  onAckChange,
  onAddIndustry,
}) {
  const industry = useMemo(() => getIndustryByLabel(industryLabel), [industryLabel]);
  const categories = useMemo(() => resolveMetaSpecialCategories(industryLabel, subNicheId), [industryLabel, subNicheId]);
  const restrictedFlags = industry?.restrictedFlags || [];
  const hasSpecialCategory = categories.length > 0;
  const hasRestricted = restrictedFlags.length > 0;
  const isNoop = !hasSpecialCategory && !hasRestricted;
  const industryMissing = !industry;

  // Surface the user's sub-niche answer from intake when the industry has one.
  // Shown as a read-only "Sub-niche: ..." line under the category declaration
  // so the user sees what Blot is sending to Meta. Editing is deferred — the
  // intake step is the canonical input. To change, the user restarts intake.
  const subNicheOption = industry?.subNiche?.options.find((o) => o.id === subNicheId) || null;

  // Missing industry — hard block.
  if (industryMissing) {
    return (
      <section>
        <h3 className="text-[13px] font-semibold text-ink mb-3">Meta Compliance</h3>
        <div className="rounded-lg border border-red-200 bg-red-50/60 p-3 flex items-start gap-2">
          <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
          <div className="text-[12px] text-red-900 leading-snug flex-1">
            Blot needs your industry before pushing this campaign to Meta — it determines
            whether special ad category restrictions apply (housing, employment, credit,
            political, gambling). Running without the right declaration can get your ad account disabled.
            <div className="mt-2">
              <button
                type="button"
                onClick={onAddIndustry}
                className="text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
              >
                Add your industry →
              </button>
            </div>
          </div>
        </div>
      </section>
    );
  }

  // Clean industry — light positive confirmation. No checkbox needed, push
  // stays enabled based on the rest of the plan checks.
  if (isNoop) {
    return (
      <section>
        <h3 className="text-[13px] font-semibold text-ink mb-3">Meta Compliance</h3>
        <div className="rounded-lg border border-emerald-200/60 bg-emerald-50/30 p-3 flex items-start gap-2">
          <ShieldCheckIcon className="w-4 h-4 text-emerald-600 mt-0.5 shrink-0" />
          <div className="text-[12px] text-emerald-900 leading-snug">
            <span className="font-medium">Standard delivery.</span> No special ad category applies
            for {industry.label} — Meta will run this campaign under normal targeting rules.
          </div>
        </div>
      </section>
    );
  }

  // Regulated or restricted — compliance surface + acknowledgement gate.
  return (
    <section>
      <h3 className="text-[13px] font-semibold text-ink mb-3">Meta Compliance</h3>
      <div className="space-y-2">
        {/* Categories that will be declared */}
        {hasSpecialCategory && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 space-y-2">
            <div className="flex items-start gap-2">
              <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
              <div className="text-[12px] text-amber-900 leading-snug">
                <div>
                  Blot will declare this campaign under Meta&apos;s{" "}
                  {categories.map((c, i) => (
                    <span key={c}>
                      <span className="font-semibold">{c.replace(/_/g, " ")}</span>
                      {i < categories.length - 1 ? ", " : ""}
                    </span>
                  ))}{" "}
                  category. This restricts targeting — typically no age, gender, or detailed
                  location below city level. Mis-declaration can disable your ad account.
                </div>
                {subNicheOption && (
                  <div className="mt-2 text-[11px] text-amber-800">
                    Based on your intake answer: <span className="font-medium">{subNicheOption.label}</span>
                  </div>
                )}
                {industry.disclaimer && (
                  <div className="mt-2 text-[11px] text-amber-800">{industry.disclaimer}</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Sub-niche answered but no category fired — rare (e.g. Finance user
            answered "insurance only"). Show the answer for transparency so
            the user can verify Blot interpreted their intake correctly. */}
        {!hasSpecialCategory && industry?.subNiche && subNicheOption && (
          <div className="rounded-lg border border-slate/15 bg-slate/[0.02] p-3 text-[12px] text-ink/70 leading-snug">
            You answered <span className="font-medium text-ink">&ldquo;{subNicheOption.label}&rdquo;</span> at intake
            &mdash; no special ad category applies. Meta will run this under standard targeting rules.
          </div>
        )}

        {/* Restricted-category flags (supplements, crypto, dating, etc.) —
            these don't trigger special_ad_categories but require separate
            written permission or policy-level restrictions from Meta. */}
        {hasRestricted && !hasSpecialCategory && industry.disclaimer && (
          <div className="rounded-lg border border-amber-200 bg-amber-50/60 p-3 flex items-start gap-2">
            <ExclamationTriangleIcon className="w-4 h-4 text-amber-600 mt-0.5 shrink-0" />
            <div className="text-[12px] text-amber-900 leading-snug">{industry.disclaimer}</div>
          </div>
        )}

        {/* Acknowledgement gate — launch button reads `acknowledged` and
            stays disabled until true. Native checkbox (no sr-only trick)
            to avoid label+hidden-input double-dispatch edge cases. */}
        <label className="flex items-start gap-2 cursor-pointer px-1">
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => onAckChange?.(e.target.checked)}
            className="mt-0.5 w-4 h-4 shrink-0 rounded border-slate/40 accent-plum cursor-pointer"
          />
          <span className="text-[12px] leading-snug text-ink/80">
            I&apos;ve reviewed the Meta compliance requirements above for{" "}
            <span className="font-medium">{industry.label}</span> and confirm they apply.
          </span>
        </label>
      </div>
    </section>
  );
}
