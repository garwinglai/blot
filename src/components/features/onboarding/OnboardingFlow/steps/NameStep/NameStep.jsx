"use client";

import { useState } from "react";

/**
 * Who Blot is working for. Prefilled from the Google account when there is one,
 * which is nearly always — so for most people this is a glance and a click, not
 * a form to fill.
 *
 * Last name is optional on purpose: Google returns a single string, and plenty
 * of real accounts are one word ("Homitage"). Demanding a surname to split from
 * a name that doesn't have one is friction with nothing behind it.
 */
export default function NameStep({ initialFirst = "", initialLast = "", onSubmit }) {
  const [first, setFirst] = useState(initialFirst);
  const [last, setLast] = useState(initialLast);
  const [submitting, setSubmitting] = useState(false);

  const canSubmit = first.trim().length > 0 && !submitting;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    try {
      await onSubmit({ first: first.trim(), last: last.trim() });
    } catch {
      setSubmitting(false);
    }
  };

  const field =
    "w-full px-4 py-3 rounded-lg border border-slate/20 text-sm text-ink placeholder:text-slate/50 focus:outline-none focus:border-plum transition-colors";

  return (
    <form onSubmit={handleSubmit}>
      <div className="text-center mb-8">
        <h1 className="text-2xl font-semibold text-ink mb-2">What should Blot call you?</h1>
        <p className="text-slate text-sm">
          Blot uses your name when it writes to you and when it signs your ads off.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="mb-1.5 block text-xs text-slate">First name</span>
          <input
            type="text"
            value={first}
            onChange={(e) => setFirst(e.target.value)}
            placeholder="Ada"
            maxLength={60}
            autoFocus
            autoComplete="given-name"
            className={field}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs text-slate">
            Last name <span className="text-slate/60">(optional)</span>
          </span>
          <input
            type="text"
            value={last}
            onChange={(e) => setLast(e.target.value)}
            placeholder="Lovelace"
            maxLength={60}
            autoComplete="family-name"
            className={field}
          />
        </label>
      </div>

      <button
        type="submit"
        disabled={!canSubmit}
        className="w-full mt-6 px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {submitting ? "Saving..." : "Continue"}
      </button>

    </form>
  );
}
