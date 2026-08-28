"use client";

import { AnimatedDots } from "@/components/ui/AnimatedDots/AnimatedDots";

export function ImportProgress({ progress }) {
  return (
    <div className="space-y-3 text-left">
      {progress.length === 0 ? (
        <div className="flex items-center gap-2 text-sm text-slate">
          <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin" />
          <span>Analyzing your brand<AnimatedDots /></span>
        </div>
      ) : (
        progress.map((p) => (
          <div key={p.step} className="flex items-center gap-2 text-sm">
            {p.done ? (
              <svg className="w-4 h-4 text-sage-deep shrink-0" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
            ) : (
              <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin shrink-0" />
            )}
            <span className={p.done ? "text-ink" : "text-slate"}>{p.status}</span>
          </div>
        ))
      )}
    </div>
  );
}

export function ErrorWithRetry({ error, importUrl, onRetry }) {
  return (
    <div className="space-y-4 text-left">
      <div className="p-4 rounded-lg bg-apricot/10 border border-apricot/20">
        <p className="text-sm text-ink">{error || "Brand analysis failed."}</p>
      </div>
      {importUrl && (
        <button
          onClick={onRetry}
          className="w-full px-4 py-3 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium transition-colors"
        >
          Try again
        </button>
      )}
    </div>
  );
}
