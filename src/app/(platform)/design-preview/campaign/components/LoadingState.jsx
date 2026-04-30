"use client";

import { CheckIcon } from "@heroicons/react/24/solid";

const STEPS = [
  "Reading your campaign metrics from Meta",
  "Detecting product and brand match",
  "Pulling industry benchmarks",
  "Comparing your performance to platform averages",
  "Estimating target CPA",
  "Scoring your campaign and recommending next step",
];

export default function LoadingState({ variant = "ticklist" }) {
  if (variant === "skeleton") return <Skeleton />;
  if (variant === "verdictOnly") return <VerdictOnly />;
  return <TickList />;
}

function TickList() {
  return (
    <div className="rounded-xl border border-slate/10 bg-paper px-5 py-5 space-y-2">
      <p className="text-sm text-slate mb-3">
        <span className="text-ink font-medium">Blot is analyzing your campaign.</span> This usually takes 5–10 seconds.
      </p>
      <ol className="space-y-2">
        {STEPS.map((s, i) => (
          <li key={i} className="flex items-center gap-2 text-sm">
            {i < 3 ? (
              <CheckIcon className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : i === 3 ? (
              <span className="w-4 h-4 border-2 border-plum border-t-transparent rounded-full animate-spin shrink-0" />
            ) : (
              <span className="w-4 h-4 rounded-full border border-slate/25 shrink-0" />
            )}
            <span className={i < 3 ? "text-slate" : i === 3 ? "text-ink" : "text-slate/60"}>{s}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function VerdictOnly() {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm text-slate">
        <span className="w-3 h-3 border-2 border-plum border-t-transparent rounded-full animate-spin" />
        Analyzing your campaign…
      </div>
      <div className="space-y-2 max-w-lg">
        <div className="h-3 bg-slate/10 rounded animate-pulse w-full" />
        <div className="h-3 bg-slate/10 rounded animate-pulse w-4/5" />
        <div className="h-3 bg-slate/10 rounded animate-pulse w-3/5" />
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <div className="h-4 bg-slate/10 rounded animate-pulse w-3/5" />
        <div className="h-4 bg-slate/10 rounded animate-pulse w-2/5" />
      </div>
      <div className="grid grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="space-y-2">
            <div className="h-7 bg-slate/10 rounded animate-pulse" />
            <div className="h-3 bg-slate/10 rounded animate-pulse w-2/3" />
          </div>
        ))}
      </div>
      <div className="h-2 bg-slate/10 rounded-full animate-pulse" />
      <div className="space-y-2">
        <div className="h-3 bg-slate/10 rounded animate-pulse" />
        <div className="h-3 bg-slate/10 rounded animate-pulse w-5/6" />
        <div className="h-3 bg-slate/10 rounded animate-pulse w-4/6" />
      </div>
    </div>
  );
}
