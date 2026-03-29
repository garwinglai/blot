"use client";

export default function HydrationProgress({ progress }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm font-medium text-ink">
        <div className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin shrink-0" />
        Importing Shopify data...
      </div>

      <div className="space-y-2 pl-6">
        {progress.map((p) => (
          <div key={p.step} className="flex items-center gap-2 text-xs text-slate">
            {p.done ? <CheckIcon /> : <SpinnerIcon />}
            {p.status}
          </div>
        ))}
      </div>
    </div>
  );
}

function CheckIcon() {
  return (
    <svg className="w-3.5 h-3.5 shrink-0 text-emerald-500" fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
    </svg>
  );
}

function SpinnerIcon() {
  return <div className="w-3.5 h-3.5 border border-slate/30 border-t-transparent rounded-full animate-spin shrink-0" />;
}
