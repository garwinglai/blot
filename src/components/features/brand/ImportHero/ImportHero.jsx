"use client";

import { useState, useEffect, useRef } from "react";

import { CheckIcon } from "@heroicons/react/24/outline";

/** Basic check that a string looks like a valid URL / domain */
function isValidUrl(input) {
  const trimmed = input.trim();
  if (!trimmed) return false;

  const withProtocol =
    trimmed.startsWith("http://") || trimmed.startsWith("https://")
      ? trimmed
      : `https://${trimmed}`;

  try {
    const parsed = new URL(withProtocol);
    return parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

const ALL_STEPS = [
  { key: "crawl", label: "Crawling site" },
  { key: "analysis", label: "Analyzing brand" },
  { key: "images", label: "Classifying images" },
  { key: "benchmarks", label: "Loading benchmarks" },
  { key: "saving", label: "Saving" },
];

function ProgressChecklist({ progress }) {
  const progressMap = {};
  for (const p of progress) progressMap[p.step] = p;

  const activeStep = ALL_STEPS.find((s) => progressMap[s.key] && !progressMap[s.key].done);

  return (
    <div className="flex flex-col gap-2">
      {ALL_STEPS.map((step) => {
        const entry = progressMap[step.key];
        const isDone = Boolean(entry?.done);
        const isActive = activeStep?.key === step.key;
        const isPending = !entry && !isDone;

        return (
          <div key={step.key} className="flex items-center gap-2.5">
            {isDone ? (
              <div className="w-4 h-4 rounded-full bg-coal flex items-center justify-center shrink-0">
                <CheckIcon className="w-2.5 h-2.5 text-cream" />
              </div>
            ) : isActive ? (
              <div className="w-4 h-4 rounded-full border-2 border-slate/30 border-t-ink animate-spin shrink-0" />
            ) : (
              <div className="w-4 h-4 rounded-full border border-silver shrink-0" />
            )}
            <span
              className={`text-xs ${
                isDone ? "text-ink" : isActive ? "text-slate" : "text-slate/50"
              }`}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export default function ImportHero({
  onImport,
  onCancel,
  isLoading,
  hasExistingData = false,
  error,
  onClearError,
  progress = [],
  elapsedSeconds = 0,
  sourceUrl,
}) {
  const [url, setUrl] = useState(sourceUrl || "");
  const [validationError, setValidationError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const hasSyncedRef = useRef(false);

  // Sync sourceUrl from SWR on first load (initial state may be empty)
  useEffect(() => {
    if (sourceUrl && !hasSyncedRef.current) {
      setUrl(sourceUrl);
      hasSyncedRef.current = true;
    }
  }, [sourceUrl]);

  // The parent's isLoading only flips once the import stream opens, and a credit
  // check runs before that. Without this the button looks dead for that round
  // trip, so hold a click state of our own until the checklist takes over.
  useEffect(() => {
    if (isLoading) setSubmitting(false);
  }, [isLoading]);

  const displayError = error || validationError;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError(null);
    onClearError?.();

    const trimmed = url.trim();
    if (!trimmed || isLoading || submitting) return;

    if (!isValidUrl(trimmed)) {
      setValidationError("Please enter a valid URL (e.g. yoursite.com)");
      return;
    }

    setSubmitting(true);
    try {
      await onImport(trimmed);
    } finally {
      setSubmitting(false);
    }
  };

  const handleChange = (e) => {
    setUrl(e.target.value);
    if (validationError) setValidationError(null);
    if (error) onClearError?.();
  };

  if (isLoading) {
    return (
      <div className="w-full flex items-start justify-between gap-3">
        <ProgressChecklist progress={progress} />
        <div className="flex items-center gap-3 shrink-0">
          <span className="text-xs text-slate/50 tabular-nums">{elapsedSeconds}s</span>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="text-xs text-slate hover:text-apricot transition-colors"
            >
              Cancel
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full">
      <span className="text-base font-medium text-ink">Share your website URL</span>
      <p className="text-[11px] text-slate mt-0.5">Blot will analyze your brand, voice, and more.</p>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 mt-3">
        <input
          type="text"
          value={url}
          onChange={handleChange}
          placeholder="yoursite.com"
          disabled={submitting}
          className={`flex-1 min-w-0 bg-transparent text-slate text-xs px-2.5 py-1.5 rounded-md border outline-none placeholder:text-slate/60 focus:border-slate disabled:opacity-60 ${
            displayError ? "border-apricot/60" : "border-silver"
          }`}
        />
        <button
          type="submit"
          disabled={!url.trim() || submitting}
          aria-busy={submitting}
          className={`nav-glow-border-ink text-xs font-medium text-paper w-32 py-1.5 rounded-md shrink-0 ${
            submitting ? "cursor-wait" : "disabled:opacity-50 disabled:cursor-not-allowed"
          }`}
        >
          {submitting ? (
            <span className="flex items-center justify-center gap-1.5">
              <span className="w-3 h-3 rounded-full border-2 border-paper/30 border-t-paper animate-spin" />
              Analyzing
            </span>
          ) : (
            "Analyze"
          )}
        </button>
      </form>

      {displayError && <p className="text-[11px] text-apricot mt-1.5">{displayError}</p>}
    </div>
  );
}
