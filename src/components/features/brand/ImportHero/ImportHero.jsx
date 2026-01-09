"use client";

import { useState } from "react";
import { Divider } from "@/components/ui";

export default function ImportHero({ onImport, isLoading, hasExistingData = false }) {
  const [url, setUrl] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (url.trim() && !isLoading) {
      onImport(url.trim());
    }
  };

  const dividerLabel = hasExistingData ? "or edit manually" : "or set up manually";

  // Show analyzing state
  if (isLoading) {
    return (
      <div className="mb-8">
        <div className="max-w-sm">
          <div className="bg-paper rounded-xl px-6 py-8 border border-silver flex flex-col items-center justify-center text-center">
            <p className="nav-glow-text text-lg">Analyzing...</p>
            <p className="text-sm text-slate mt-2">
              This'll just take a moment
            </p>
          </div>
        </div>
        <Divider label={dividerLabel} />
      </div>
    );
  }

  return (
    <div className="mb-8">
      {/* Simple hero card */}
      <div className="max-w-sm">
        <div className="bg-paper rounded-xl px-6 py-5 border border-silver">
          {/* Title and subtitle */}
          <div className="mb-4">
            <span className="text-sm font-medium text-ink">
              {hasExistingData ? "Update from your website" : "Import from your website"}
            </span>
            <p className="text-xs text-slate mt-1">
              We'll extract colors, copy & more
            </p>
          </div>

          {/* URL input + Analyze button */}
          <form onSubmit={handleSubmit} className="flex items-center gap-3">
            <input
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="yoursite.com"
              className="flex-1 bg-transparent text-slate text-sm px-3 py-2 rounded-lg border border-silver outline-none placeholder:text-slate/60 focus:border-slate"
            />
            <button
              type="submit"
              disabled={!url.trim()}
              className="text-sm font-medium bg-ink text-paper px-4 py-2 rounded-lg transition-colors hover:bg-ink/80 disabled:bg-ink/50 disabled:cursor-not-allowed"
            >
              Analyze
            </button>
          </form>
        </div>
      </div>

      {/* Divider */}
      <Divider label={dividerLabel} />
    </div>
  );
}
