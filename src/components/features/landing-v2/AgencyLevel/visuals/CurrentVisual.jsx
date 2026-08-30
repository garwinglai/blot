"use client";

import { VisualCard, CardBody } from "./VisualChrome";
import BlotMark from "../../BlotMark";

/**
 * The platform changes Blot tracks, in the order they happened.
 *
 * ⚠️ THIS CARD HAS NO PHOTOGRAPH AND THAT IS THE RIGHT CALL, NOT A REGRESSION.
 * Two earlier versions were image-led — the ad in three placements, then the ad
 * rebuilt square to vertical — and both were off topic in the same way: they
 * showed Blot's OUTPUT, when the row promises knowledge of Meta's PLATFORM. A
 * format change is one consequence of one update. What a reader is buying is
 * that somebody is following all of them. That is a timeline, and a timeline is
 * made of words.
 *
 * ⚠️ TWO COLUMNS ON A CONTAINER QUERY, NOT A BREAKPOINT — the same rule the
 * funnel card had to learn. This card's width does not track the window: at 768
 * the tab list takes its share back and the box drops to ~415px, so a viewport
 * breakpoint would split the columns exactly where there is no room for two.
 * 500 is the CONTENT width (container-type: inline-size subtracts the card's own
 * padding before comparing), which clears 268 for the rail + 24 gap + 24 rule +
 * ~200 for the reply.
 *
 * ⚠️ THE CHANGE IS THE HEADLINE AND META'S NAME FOR IT IS THE FOOTNOTE, NOT THE
 * other way round. This ran "Andromeda" in ink with the consequence greyed
 * underneath, which sells the codename — trivia that flatters whoever wrote the
 * card. What a reader spending $400 a day needs off a glance is WHAT HAPPENED:
 * Apple's tracking support went away, interests got retired, broad now beats
 * narrow. The codename still earns its place on the second line, because naming
 * the thing is the proof we were actually watching, but it is evidence for the
 * headline rather than the headline itself.
 *
 * ⚠️ THE YEARS ARE FACTUAL CLAIMS ABOUT ANOTHER COMPANY, AND THEY ARE THE ONLY
 * THING ON THIS PAGE I CANNOT VERIFY FROM THIS REPO. Everything else in the band
 * is either the reader's own data or a position the codebase holds. These are
 * dates in Meta's history: check them before this ships, and treat a wrong year
 * here as worse than no year, because the whole card is an assertion that we
 * follow this closely.
 *
 * ⚠️ THE LAST ROW IS MARKED CURRENT, WHICH IS WHAT MAKES IT A TIMELINE RATHER
 * THAN A LIST. Four undifferentiated bullets say "here are some things that
 * happened". A rail that ends on a filled plum dot says "and this is where it
 * stands today", which is the actual claim in the words "stays up to date".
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
