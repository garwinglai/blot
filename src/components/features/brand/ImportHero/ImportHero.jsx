"use client";

import { useState, useEffect } from "react";
import { LockClosedIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import ImportProgress from "./ImportProgress";
import ReanalyzeButton from "./ReanalyzeButton";

/** Basic check that a string looks like a valid URL / domain */
function isValidUrl(input) {
  const trimmed = input.trim();
  if (!trimmed) return false;
  const withProtocol = /^https?:\/\//.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    return new URL(withProtocol).hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * The website the kit is read from, as one row: the address and the button that reads it.
 * It sits above the tabs on every visit, so it is sized like a toolbar, not a hero.
 */
export default function ImportHero({
  onImport, onCancel, isLoading, hasExistingData = false, error, onClearError,
  progress = [], elapsedSeconds = 0, sourceUrl,
}) {
  const [url, setUrl] = useState(sourceUrl || "");
  const [validationError, setValidationError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // SWR fills sourceUrl after mount. Take it once, while the field is still untouched.
  useEffect(() => { if (sourceUrl) setUrl((u) => u || sourceUrl); }, [sourceUrl]);

  // The parent's isLoading only flips once the import stream opens, and a credit check runs
  // before that. Hold a click state of our own so the button never looks dead in between.
  useEffect(() => { if (isLoading) setSubmitting(false); }, [isLoading]);

  if (isLoading) return <ImportProgress progress={progress} elapsedSeconds={elapsedSeconds} onCancel={onCancel} />;

  const displayError = error || validationError;
  const handleSubmit = async (e) => {
    e.preventDefault();
    setValidationError(null);
    onClearError?.();
    const trimmed = url.trim();
    if (!trimmed || submitting) return;
    if (!isValidUrl(trimmed)) return setValidationError("Enter a valid web address, like yoursite.com");
    setSubmitting(true);
    try { await onImport(trimmed); } finally { setSubmitting(false); }
  };
  const handleChange = (e) => {
    setUrl(e.target.value);
    if (validationError) setValidationError(null);
    if (error) onClearError?.();
  };

  // Two lines, each doing one job: what the button does, and how to keep something through it.
  // The lock line only shows once there is a kit to keep.
  return (
    <form onSubmit={handleSubmit}>
      <p className="text-[13px] text-ink mb-2">Analyze your website and Blot fills out your brand kit for you.</p>
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={url}
          onChange={handleChange}
          placeholder="yoursite.com"
          aria-label="Your website"
          aria-invalid={displayError ? true : undefined}
          disabled={submitting}
          className={`h-8 flex-1 min-w-0 bg-paper text-ink text-[13px] px-2.5 rounded-md border outline-none placeholder:text-slate focus:border-transparent focus:ring-2 focus:ring-plum disabled:opacity-60 ${
            displayError ? "border-apricot/60" : "border-silver"
          }`}
        />
        {hasExistingData ? (
          <ReanalyzeButton disabled={!url.trim()} loading={submitting} />
        ) : (
          <Button type="submit" size="sm" disabled={!url.trim() || submitting} loading={submitting} className="shrink-0">
            Analyze
          </Button>
        )}
      </div>
      {displayError && <p className="text-xs text-apricot-deep mt-1.5">{displayError}</p>}
      {hasExistingData && (
        <p className="flex items-center gap-1.5 text-xs text-slate mt-2">
          <LockClosedIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Lock anything you want to keep, since re-analyzing replaces the rest.
        </p>
      )}
    </form>
  );
}
