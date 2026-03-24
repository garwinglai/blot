"use client";

import { useState } from "react";

export default function UrlInput({ onSubmit, detecting, error: externalError, disabled }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(null);

  const handleSubmit = () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Please enter your website URL");
      return;
    }
    const fullUrl = trimmed.match(/^https?:\/\//) ? trimmed : `https://${trimmed}`;
    try {
      new URL(fullUrl);
    } catch {
      setError("Please enter a valid URL");
      return;
    }
    setError(null);
    onSubmit(fullUrl);
  };

  const displayError = error || externalError;

  return (
    <div className="space-y-3">
      <div>
        <input
          type="text"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setError(null); }}
          onKeyDown={(e) => { if (e.key === "Enter" && url.trim() && !detecting && !disabled) handleSubmit(); }}
          placeholder="www.yourbrand.com"
          className="w-full px-4 py-3 rounded-lg border border-silver bg-paper text-ink text-sm placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
          disabled={detecting || disabled}
        />
        {displayError && <p className="text-xs text-apricot mt-1.5 text-left">{displayError}</p>}
      </div>
      <button
        onClick={handleSubmit}
        disabled={!url.trim() || detecting || disabled}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {detecting ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Checking...
          </span>
        ) : "Continue"}
      </button>
    </div>
  );
}
