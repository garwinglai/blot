"use client";

import { contactLabel, isPrivacyValid } from "./formSpec";

/**
 * Phone mockup that mimics Meta's Instant Form as a lead sees it: intro
 * headline, the contact fields (prefilled-looking), custom questions, the
 * privacy consent line, a submit button, then the thank-you screen below. The
 * point is truth — the user sees exactly what ships, so nothing surprises them
 * on the live ad.
 */
export default function FormPreview({ spec }) {
  const hasPrivacy = isPrivacyValid(spec);
  // The intro screen ships only when BOTH the headline and body are set (Meta
  // requires both) — so the mock shows it only then, matching what leads see.
  const showIntro = Boolean(spec.headline?.trim() && spec.description?.trim());
  return (
    <div className="md:sticky md:top-0">
      <p className="text-[11px] text-slate/60 mb-2">What leads see</p>
      <div className="rounded-[1.75rem] border-[6px] border-coal/80 bg-card overflow-hidden shadow-md">
        <div className="h-5 bg-coal/80" />
        <div className="p-4 space-y-3 text-left">
          {showIntro && (
            <div className="space-y-1">
              <p className="text-[13px] font-semibold text-ink leading-snug">{spec.headline.trim()}</p>
              <p className="text-[10px] text-slate/70 leading-snug">{spec.description.trim()}</p>
            </div>
          )}

          {spec.standardFields.map((f) => (
            <PreviewField key={f} label={contactLabel(f)} />
          ))}
          {spec.customQuestions.filter((q) => q.label?.trim()).map((q, i) => (
            <PreviewField key={`c${i}`} label={q.label} />
          ))}

          <div className="flex items-start gap-1.5 pt-1">
            <div className="w-3 h-3 mt-0.5 rounded-[3px] border border-slate/40 shrink-0" />
            <p className={`text-[9px] leading-snug ${hasPrivacy ? "text-slate/70" : "text-red-500"}`}>
              {hasPrivacy ? "I agree to the privacy policy." : "Privacy policy required"}
            </p>
          </div>

          <div className="rounded-md bg-[#1877F2] text-white text-center text-[11px] font-medium py-2">
            Submit
          </div>
        </div>

        <div className="border-t border-slate/15 p-4 space-y-1">
          <p className="text-[11px] font-semibold text-ink">{spec.thankYouTitle?.trim() || "Thanks — we got it."}</p>
          <p className="text-[10px] text-slate/70 leading-snug">{spec.thankYouBody?.trim() || "We'll be in touch shortly."}</p>
        </div>
      </div>
    </div>
  );
}

function PreviewField({ label }) {
  return (
    <div>
      <p className="text-[9px] text-slate/60 mb-0.5">{label}</p>
      <div className="h-6 rounded-md border border-slate/20 bg-paper" />
    </div>
  );
}
