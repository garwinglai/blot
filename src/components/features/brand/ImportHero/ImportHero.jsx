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

/** All steps shown as a checklist from the start */
const ALL_STEPS = [
  { key: "crawl", label: "Smart Crawl", estimate: "~15s" },
  { key: "analysis", label: "Brand Analysis", estimate: "~5s" },
  { key: "images", label: "Image Classification", estimate: "~8s" },
  { key: "benchmarks", label: "Industry Benchmarks", estimate: "~1s" },
  { key: "saving", label: "Saving", estimate: "~1s" },
];

function ProgressChecklist({ progress }) {
  // Build a map of step key -> progress data for quick lookup
  const progressMap = {};
  for (const p of progress) {
    progressMap[p.step] = p;
  }

  return (
    <div className="space-y-3">
      {ALL_STEPS.map(({ key, label, estimate }) => {
        const data = progressMap[key];
        const isDone = data?.done;
        const isActive = data && !data.done;
        const isPending = !data;

        return (
          <div key={key} className="flex items-start gap-2.5">
            {/* Indicator */}
            <div className="mt-0.5 flex-shrink-0">
              {isDone ? (
                <div className="w-4 h-4 rounded-full bg-ink flex items-center justify-center">
                  <CheckIcon className="w-2.5 h-2.5 text-paper" />
                </div>
              ) : isActive ? (
                <div className="w-4 h-4 rounded-full border-2 border-slate/30 border-t-ink animate-spin" />
              ) : (
                <div className="w-4 h-4 rounded-full border border-silver" />
              )}
            </div>

            {/* Label + status */}
            <div className="min-w-0">
              <span className={`text-xs font-medium ${isPending ? "text-slate/40" : "text-ink"}`}>
                {label}
                {!isDone && (
                  <span
                    className={`font-normal ml-1.5 ${isPending ? "text-slate/30" : "text-slate/50"}`}
                  >
                    {estimate}
                  </span>
                )}
              </span>
              {data?.status && (
                <p className={`text-xs mt-0.5 ${isDone ? "text-slate/60" : "text-slate"}`}>
                  {data.status}
                </p>
              )}
            </div>
          </div>
        );
      })}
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
  lastImportDuration,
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

  // Show analyzing state with progress
  if (isLoading) {
    return (
      <div className="max-w-sm">
        <div className="bg-paper rounded-xl px-6 py-6 border border-silver">
          <p className="text-sm font-medium text-ink mb-4">
            Analyzing your brand{" "}
            <span className="font-normal text-slate/60">&middot; {elapsedSeconds}s</span>
          </p>
          <ProgressChecklist progress={progress} />
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-sm">
      <div className="bg-paper rounded-xl px-6 py-5 border border-silver">
        {/* Title and subtitle */}
        <div className="mb-4">
          <span className="text-sm font-medium text-ink">
            {hasExistingData ? "Update from your website" : "Import from your website"}
          </span>
          <p className="text-xs text-slate mt-1">We'll extract colors, copy & more</p>
        </div>

        {/* URL input + Analyze button */}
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

        {/* Last scraped timestamp + URL */}
        {lastScrapedAt && (
          <p className="text-xs text-slate/50 mt-2">
            Last scraped{" "}
            {new Date(lastScrapedAt).toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}{" "}
            at{" "}
            {new Date(lastScrapedAt).toLocaleTimeString(undefined, {
              hour: "numeric",
              minute: "2-digit",
            })}
            {sourceUrl && (
              <>
                {": "}
                <span className="text-slate/70">{sourceUrl.replace(/^https?:\/\//, "")}</span>
              </>
            )}
          </p>
        )}
        {lastImportDuration != null && (
          <p className="text-xs text-slate/50 mt-1">Scraped in {lastImportDuration}s</p>
        )}

        {/* Error message */}
        {displayError && <p className="text-xs text-apricot mt-2">{displayError}</p>}
      </div>
    </div>
  );
}
