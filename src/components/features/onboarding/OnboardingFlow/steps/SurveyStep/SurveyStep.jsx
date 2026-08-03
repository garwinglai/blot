"use client";

import { useState } from "react";
import OptionList from "./OptionList";

/*
 * One question, one screen. Used for both end-of-onboarding questions.
 * `freeTextFor` names the option that reveals an optional text box (e.g.
 * "Somewhere else") so the answer stays usable instead of a dead bucket.
 */
export default function SurveyStep({
  title,
  subtitle,
  options,
  freeTextFor,
  freeTextPlaceholder,
  ctaLabel = "Continue",
  initialValue = null,
  initialFreeText = "",
  onSubmit,
}) {
  const [value, setValue] = useState(initialValue);
  const [freeText, setFreeText] = useState(initialFreeText || "");
  const [submitting, setSubmitting] = useState(false);

  const showFreeText = !!freeTextFor && value === freeTextFor;

  const handleSubmit = async () => {
    if (!value || submitting) return;
    setSubmitting(true);
    try {
      await onSubmit(value, showFreeText ? freeText.trim() || null : null);
    } catch {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="text-center mb-8">
        <h1 className="text-2xl font-semibold text-ink mb-2">{title}</h1>
        {subtitle && <p className="text-slate text-sm">{subtitle}</p>}
      </div>

      <OptionList options={options} value={value} onChange={setValue} />

      {showFreeText && (
        <input
          type="text"
          value={freeText}
          onChange={(e) => setFreeText(e.target.value)}
          placeholder={freeTextPlaceholder}
          maxLength={120}
          autoFocus
          className="w-full mt-3 px-4 py-3 rounded-lg border border-slate/20 text-sm text-ink placeholder:text-slate/50 focus:outline-none focus:border-plum transition-colors"
        />
      )}

      <button
        onClick={handleSubmit}
        disabled={!value || submitting}
        className="w-full mt-6 px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {submitting ? "Saving..." : ctaLabel}
      </button>
    </div>
  );
}
