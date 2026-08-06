"use client";

import { useState } from "react";
import { Button, TextArea } from "@/components/ui";
import { useReviewPrompt } from "@/hooks";
import StarRating from "./StarRating";

/**
 * In-app testimonial card. Renders in chat after an analysis and on the
 * campaign page, both driven by the same server-side eligibility check, so it
 * can never show twice or outlive a submission.
 *
 * The copy states the credits land whatever they write. That is not a nicety:
 * an incentive the user believes is conditional on praise is the thing that
 * makes an incentivized review a problem, so the promise has to be visible.
 */
export default function ReviewPromptCard() {
  const { isEligible, credits, submit, dismiss } = useReviewPrompt();
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);

  if (!isEligible && !done) return null;

  const handleSubmit = async () => {
    if (!rating || !body.trim()) return;
    setSaving(true);
    setError(null);
    const result = await submit({ rating, body: body.trim(), consentPublic: consent });
    setSaving(false);
    if (result.success) setDone(true);
    else setError(result.error);
  };

  if (done) {
    return (
      <div className="mt-3 p-3 rounded-lg border border-neutral-200 dark:border-neutral-700">
        <p className="text-[12px] text-neutral-700 dark:text-neutral-300">
          Thanks. {credits} credits are in your account.
        </p>
      </div>
    );
  }

  return (
    <div className="mt-3 p-4 rounded-lg border border-neutral-200 dark:border-neutral-700">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[13px] font-semibold text-neutral-900 dark:text-neutral-100">
            Leave a review
          </p>
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
            We add {credits} credits to your account whatever you write.
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          className="text-[11px] text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
        >
          Not now
        </button>
      </div>

      <div className="mt-3">
        <StarRating value={rating} onChange={setRating} disabled={saving} />
      </div>

      <TextArea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        placeholder="What changed since you started using Blot?"
        rows={3}
        disabled={saving}
        className="mt-3 text-[12px]"
      />

      <label className="flex items-start gap-2 mt-3 cursor-pointer">
        <input
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          disabled={saving}
          className="mt-0.5"
        />
        <span className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-snug">
          You can use my name and company with this
        </span>
      </label>

      {error && <p className="text-[11px] text-red-600 mt-2">{error}</p>}

      <Button
        size="sm"
        className="mt-3"
        disabled={!rating || !body.trim() || saving}
        onClick={handleSubmit}
      >
        {saving ? "Sending" : "Send"}
      </Button>
    </div>
  );
}
