"use client";

import { contactLabel, isPrivacyValid } from "./formSpec";

/**
 * Phone mockup that mimics Meta's Instant Form as a lead sees it. When an intro
 * screen is on, the preview gets two tabs — "Intro screen" (the context card the
 * lead sees first) and "Form" (the questions + privacy + thank-you). The point
 * is truth: the user previews exactly what ships, in the order it ships.
 */
export default function FormPreview({ spec, hasIntro = false, activeTab = "form", onTabChange }) {
  return (
    <div className="md:sticky md:top-0">
      {hasIntro ? (
        <div className="flex items-center gap-1 mb-2">
          <PreviewTab label="Intro screen" active={activeTab === "intro"} onClick={() => onTabChange?.("intro")} />
          <PreviewTab label="Form" active={activeTab === "form"} onClick={() => onTabChange?.("form")} />
        </div>
      ) : (
        <p className="text-[11px] text-slate/60 mb-2">What leads see</p>
      )}

      <div className="rounded-[1.75rem] border-[6px] border-coal/80 bg-card overflow-hidden shadow-md">
        <div className="h-5 bg-coal/80" />
        {hasIntro && activeTab === "intro"
          ? <IntroCardScreen spec={spec} />
          : <FormScreen spec={spec} />}
      </div>
    </div>
  );
}

// The context card: headline + body, then a button to continue into the form.
// Matches Meta's intro screen. Placeholders show while the copy is still empty.
function IntroCardScreen({ spec }) {
  return (
    <div className="p-4 min-h-[220px] flex flex-col text-left">
      <p className="text-[14px] font-semibold text-ink leading-snug">
        {spec.headline?.trim() || <span className="text-slate/40">Your headline</span>}
      </p>
      <p className="text-[11px] text-slate/70 leading-snug mt-1.5 flex-1">
        {spec.description?.trim() || <span className="text-slate/40">A line of text shown under the headline.</span>}
      </p>
      <div className="rounded-md bg-[#1877F2] text-white text-center text-[11px] font-medium py-2 mt-3">
        Continue
      </div>
    </div>
  );
}

function FormScreen({ spec }) {
  const hasPrivacy = isPrivacyValid(spec);
  return (
    <>
      <div className="p-4 space-y-3 text-left">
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
    </>
  );
}

function PreviewTab({ label, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-[11px] px-2.5 py-1 rounded-md transition-colors ${
        active ? "bg-plum/10 text-plum font-medium" : "text-slate/60 hover:text-ink"
      }`}
    >
      {label}
    </button>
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
