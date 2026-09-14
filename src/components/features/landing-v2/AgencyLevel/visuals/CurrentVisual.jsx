"use client";

import { VisualCard, CardBody } from "./VisualChrome";
import BlotMark from "../../BlotMark";

/**
 * The platform changes Blot tracks, in the order they happened.
 *
 * No photograph, deliberately: the row promises knowledge of Meta's platform,
 * not a sample of Blot's output, and that is a timeline, made of words.
 *
 * Two columns on a container query, not a breakpoint, because this card's
 * width does not track the viewport (at 768 the tab list takes its share back
 * and the box drops to ~415px). 500 is the content width, which clears 268 for
 * the rail plus the gap, rule, and reply column.
 *
 * The change is the headline and Meta's codename for it is the footnote. A
 * reader spending real daily budget needs what happened first (tracking
 * support went away, interests got retired, broad beats narrow); the codename
 * is evidence that we were watching, not the headline itself.
 *
 * ⚠️ The years are factual claims about Meta's history, not the reader's data
 * or a position this codebase holds, so they are the one thing here not
 * verifiable from the repo. Keep them accurate.
 *
 * The last row is marked current, which is what makes this a timeline rather
 * than a list of bullets: the filled dot says where things stand today.
 */
const CHANGES = [
  { year: "2021", title: "Apple tracking support removed", name: "ATT signal loss" },
  { year: "2022", title: "Detailed interests retired", name: "Targeting cuts" },
  { year: "2023", title: "Placement and budget automated", name: "Advantage+" },
  { year: "2025", title: "Broad targeting beats narrow", name: "Andromeda" },
];

export default function CurrentVisual() {
  return (
    <VisualCard caption="Meta keeps changing. Blot keeps up." className="@container">
      <CardBody className="gap-4 @[500px]:flex-row @[500px]:items-start @[500px]:gap-6">
        <ol className="space-y-0 @[500px]:w-[268px] @[500px]:shrink-0">
          {CHANGES.map(({ year, title, name }, i) => {
            const current = i === CHANGES.length - 1;
            return (
              <li key={name} className="flex gap-3">
                {/* The rail: a dot per change, and the line between them drawn by
                    every row except the last, so the timeline stops where the
                    present does. */}
                <div className="flex shrink-0 flex-col items-center">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      current ? "bg-plum ring-2 ring-plum/25" : "bg-silver"
                    }`}
                  />
                  {!current && <span className="w-px flex-1 bg-ink/[0.10]" />}
                </div>

                <div className={`min-w-0 ${current ? "pb-0" : "pb-5"}`}>
                  <p className="flex items-baseline gap-2">
                    <span className="font-mono text-[11px] tabular-nums text-slate">{year}</span>
                    <span className="text-[13px] font-medium leading-tight text-ink">{title}</span>
                  </p>
                  <p className="mt-0.5 text-[11px] leading-snug text-slate">{name}</p>
                </div>
              </li>
            );
          })}
        </ol>

        <div className="flex min-w-0 flex-1 items-start gap-2.5 @[500px]:border-l @[500px]:border-ink/[0.06] @[500px]:pl-6">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-plum/10 ring-1 ring-plum/15">
            <BlotMark alt="" className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="mb-1 text-[10px] font-medium text-slate">Blot</p>
            <p className="text-[12px] leading-relaxed text-ink/85 md:text-[13px]">
              Every one of these changed how a campaign should be built. Your plans follow the
              current answer, not the one that worked three years ago.
            </p>
          </div>
        </div>
      </CardBody>
    </VisualCard>
  );
}
