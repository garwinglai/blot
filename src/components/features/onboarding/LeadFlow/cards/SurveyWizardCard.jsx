"use client";

import { useEffect, useState } from "react";
import { Input } from "@/components/ui";

/**
 * One survey question, answered by tapping.
 *
 * ⚠️ Options come from lib/onboarding/surveyOptions.js, which the signed-in
 * flow also uses. A second list of budget bands here would put the answer a
 * visitor gives before signup and the answer the account stores in different
 * vocabularies.
 *
 * ⚠️ Tapping an option submits it. No Continue button, since a second click to
 * confirm the first exists only to be a click. The free-text branch is the
 * exception: it needs somewhere to type before it can be sent.
 *
 * ⚠️ Full-width rows, not pills: wrapped pills reflow by width, so "Under
 * $1,000" and "More than $30,000" can end up side by side and a ranked list
 * stops looking ranked. Rows keep one answer per line in order.
 */
export default function SurveyWizardCard({ question, index, total, onAnswer, busy }) {
  const [pendingOther, setPendingOther] = useState(null);
  const [other, setOther] = useState("");

  // A new question must never inherit the previous one's open text field.
  useEffect(() => {
    setPendingOther(null);
    setOther("");
  }, [question.key]);

  const choose = (value) => {
    if (busy) return;
    if (question.freeTextFor && value === question.freeTextFor) return setPendingOther(value);
    onAnswer({ q: question.key, v: value });
  };

  return (
    <div className="mt-2 rounded-lg border border-silver/40 bg-raised p-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium text-ink">{question.title}</p>
        <span className="shrink-0 text-xs text-slate">
          {index + 1} of {total}
        </span>
      </div>
      {question.subtitle && (
        <p className="mt-1 text-xs leading-relaxed text-slate">{question.subtitle}</p>
      )}

      <div className="mt-3 flex flex-col gap-1.5">
        {question.options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => choose(option.value)}
            disabled={busy}
            className={`w-full rounded-md border px-3 py-2.5 text-left text-sm transition-colors disabled:opacity-50 ${
              pendingOther === option.value
                ? "border-ink bg-ink text-paper"
                : "border-silver/50 text-ink hover:border-silver hover:bg-ink/5"
            }`}
          >
            {option.label}
          </button>
        ))}
      </div>

      {pendingOther && (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (busy) return;
            // An empty box still answers the question — they picked "somewhere
            // else". Blocking on the detail would trap them on a question they
            // have already answered.
            onAnswer({ q: question.key, v: pendingOther, other: other.trim() || null });
          }}
        >
          <Input
            value={other}
            onChange={(e) => setOther(e.target.value)}
            placeholder={question.freeTextPlaceholder}
            disabled={busy}
            autoFocus
          />
          <button
            type="submit"
            disabled={busy}
            className="shrink-0 rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            Send
          </button>
        </form>
      )}
    </div>
  );
}
