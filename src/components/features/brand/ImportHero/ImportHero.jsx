"use client";

import { useState } from "react";
import { Divider } from "@/components/ui";

export default function ImportHero({ onImport, isLoading }) {
  const [url, setUrl] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (url.trim() && !isLoading) {
      onImport(url.trim());
    }
  };

  return (
    <div className="mb-8">
      {/* Simple hero card */}
      <div className="max-w-sm">
        <div className="bg-paper rounded-xl px-6 py-5 border border-silver">
          {/* Title and subtitle */}
          <div className="mb-4">
            <span className="text-sm font-medium text-ink">
              Import from your website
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
              disabled={isLoading}
              className="flex-1 bg-transparent text-slate text-sm px-3 py-2 rounded-lg border border-silver outline-none placeholder:text-slate/60 focus:border-slate disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={isLoading || !url.trim()}
              className="text-sm font-medium text-slate px-4 py-2 rounded-lg border border-silver transition-colors hover:bg-silver/20 disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {isLoading ? "Analyzing..." : "Analyze"}
            </button>
          </form>
        </div>
      </div>

      {/* Divider */}
      <Divider label="or set up manually" />
    </div>
  );
}
