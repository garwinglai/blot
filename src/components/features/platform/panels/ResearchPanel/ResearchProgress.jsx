"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
import { stepStates } from "@/lib/ads/research/researchProgressSteps";

/**
 * What Blot is doing, while it does it.
 *
 * ⚠️ These are real streamed events, not a timed animation. A run takes one to
 * three rounds of searching and reads a different number of libraries each time,
 * so a timer would be wrong most runs.
 *
 * The search terms are shown because everything downstream depends on them, and
 * they are the one decision the owner can check while it works.
 */
const LABELS = {
  started: "Working out what to search for",
  searching: "Searching the Ad Library",
  picking: "Deciding who actually competes with you",
  libraries: "Reading each rival's full ad library",
  reading: "Looking for what the long-runners have in common",
  angles: "Tagging every ad by the angle it sells on",
  saving: "Saving your research",
};

export default function ResearchProgress({ progress = [], subject, named = false }) {
  // Derived in a pure module so it can actually be tested, and so the checklist
  // lands with its first row already active rather than a screen of grey — see
  // lib/ads/research/researchProgressSteps.js.
  const rows = stepStates(progress, { named });

  // The route resends the whole accumulated list on each event, because the
  // shared hook keeps one entry per step name — see runResearch.js.
  const terms = progress.find((e) => e.step === "searching")?.terms || [];
  const read = progress.find((e) => e.step === "libraries")?.read || [];

  return (
    <div className="flex h-full min-h-0 flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-sm space-y-5">
        <div>
          <p className="text-[15px] font-semibold text-ink">Researching {subject}</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-slate">
            Two or three minutes. You can leave this tab and come back.
          </p>
        </div>

        <ul className="space-y-2.5" aria-live="polite" aria-busy="true">
          {rows.map(({ step: s, state }) => {
            const complete = state === "complete";
            const active = state === "active";
            return (
              <li key={s} className="flex items-start gap-2.5 text-[13px]">
                <span
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    complete ? "border-plum bg-plum" : active ? "border-plum" : "border-slate/25"
                  }`}
                  aria-hidden="true"
                >
                  {complete && <CheckIcon className="h-2.5 w-2.5 text-cream" strokeWidth={3} />}
                  {active && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-plum" />}
                </span>
                <span className="min-w-0">
                  <span className={complete ? "text-slate" : active ? "font-medium text-ink" : "text-slate/45"}>
                    {LABELS[s]}
                  </span>
                  {/* The detail under a step is the evidence that it is real. */}
                  {s === "searching" && terms.length > 0 && (
                    <span className="mt-1.5 flex flex-wrap gap-1">
                      {terms.map((t) => (
                        <span
                          key={t}
                          className="rounded-full bg-ink/[0.07] px-2 py-0.5 text-[11.5px] leading-normal text-ink"
                        >
                          {t}
                        </span>
                      ))}
                    </span>
                  )}
                  {s === "libraries" && read.length > 0 && (
                    <span className="mt-1 block text-[11.5px] leading-relaxed text-slate">
                      {read.map((r) => `${r.page_name} (${r.ad_count})`).join(", ")}
                    </span>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
