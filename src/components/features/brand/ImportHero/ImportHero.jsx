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
  const doneCount = ALL_STEPS.filter((s) => progressMap[s.key]?.done).length;
  const current = activeStep || ALL_STEPS[Math.min(doneCount, ALL_STEPS.length - 1)];

  return (
    <div className="flex items-center gap-2.5">
      {doneCount === ALL_STEPS.length ? (
        <div className="w-4 h-4 rounded-full bg-ink flex items-center justify-center">
          <CheckIcon className="w-2.5 h-2.5 text-paper" />
        </div>
      ) : (
        <div className="w-4 h-4 rounded-full border-2 border-slate/30 border-t-ink animate-spin" />
      )}
      <span className="text-xs text-slate">
        {current.label}
        <span className="text-slate/50 ml-1.5">
          {doneCount}/{ALL_STEPS.length}
        </span>
      </span>
    </div>
  );
}

export default function ImportHero({
  onImport,
  isLoading,
  hasExistingData = false,
  error,
  onClearError,
  progress = [],
  elapsedSeconds = 0,
  sourceUrl,
  lastScrapedAt,
}) {
  const [url, setUrl] = useState(sourceUrl || "");
  const [validationError, setValidationError] = useState(null);
  const hasSyncedRef = useRef(false);

  // Sync sourceUrl from SWR on first load (initial state may be empty)
  useEffect(() => {
    if (sourceUrl && !hasSyncedRef.current) {
      setUrl(sourceUrl);
      hasSyncedRef.current = true;
    }
  }, [sourceUrl]);

  const displayError = error || validationError;

  const handleSubmit = (e) => {
    e.preventDefault();
    setValidationError(null);
    onClearError?.();

    const trimmed = url.trim();
    if (!trimmed || isLoading) return;

    if (!isValidUrl(trimmed)) {
      setValidationError("Please enter a valid URL (e.g. yoursite.com)");
      return;
    }

    onImport(trimmed);
  };

  const handleChange = (e) => {
    setUrl(e.target.value);
    if (validationError) setValidationError(null);
    if (error) onClearError?.();
  };

  if (isLoading) {
    return (
      <div className="w-full flex items-center justify-between gap-3">
        <ProgressChecklist progress={progress} />
        <span className="text-xs text-slate/50 tabular-nums">{elapsedSeconds}s</span>
      </div>
    );
  }

  return (
    <div className="w-full flex items-start gap-6">
      {/* Left: title + description */}
      <div className="flex-1 min-w-0">
        <span className="text-sm font-medium text-ink">Share your website URL</span>
        <p className="text-xs text-slate mt-1">Blot will analyze your brand, voice, and more.</p>
      </div>

      {/* Right: input + Analyze, with timestamp underneath */}
      <div className="flex-1 min-w-0">
        <form onSubmit={handleSubmit} className="flex items-center gap-3">
          <input
            type="text"
            value={url}
            onChange={handleChange}
            placeholder="yoursite.com"
            className={`flex-1 bg-transparent text-slate text-sm px-3 py-2 rounded-lg border outline-none placeholder:text-slate/60 focus:border-slate ${
              displayError ? "border-apricot/60" : "border-silver"
            }`}
          />
          <button
            type="submit"
            disabled={!url.trim()}
            className="text-sm font-medium bg-ink text-paper px-4 py-2 rounded-lg transition-colors hover:bg-ink/80 disabled:bg-ink/50 disabled:cursor-not-allowed"
          >
            Analyze
          </button>
        </form>

        {/* Last updated timestamp */}
        {lastScrapedAt && (
          <p className="text-xs text-slate/50 mt-2">
            Last updated at:{" "}
            {new Date(lastScrapedAt).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
        )}

        {/* Error message */}
        {displayError && <p className="text-xs text-apricot mt-2">{displayError}</p>}
      </div>
    </div>
  );
}
