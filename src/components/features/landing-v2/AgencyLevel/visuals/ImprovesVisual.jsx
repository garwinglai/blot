"use client";

import { VisualCard, CardBody } from "./VisualChrome";
import BlotMark from "../../BlotMark";

/**
 * Past campaigns on the left, Blot reading across all of them on the right.
 *
 * ⚠️ THREE CAMPAIGNS, NOT ONE, AND THAT IS THE ARGUMENT. An earlier version put
 * a single finished campaign next to Blot citing one row of it, which showed
 * RECALL. This row's claim is that the pile compounds, and the only way to draw
 * compounding is to show more than one thing in the pile. Blot's reply names two
 * of the three, so the reader can see it reading across them rather than at one.
 *
 * ⚠️ THE ARITHMETIC IS CHECKABLE AND IT MATCHES THE SHOWCASE. $96 over 2 sales
 * IS $48, and $48 against a $40 margin IS the reason to stop — the same account
 * and the same numbers as the Performance Analyst scene above. A reader who
 * checks has found consistency rather than a coincidence.
 *
 * ⚠️ RESULTS BELONG TO THE READER, NOT TO US. Every figure here is one of their
 * own campaign's costs. There is no lift, no ROAS and no before-and-after, which
 * would be a performance claim with nothing behind it (VisualChrome).
 */
const CAMPAIGNS = [
  { name: "Spring Trail", when: "Mar", stat: "$31 a sale", tone: "good" },
  { name: "Summer Fresh", when: "Jul", stat: "$48 a sale", tone: "warn" },
  { name: "Gear Refresh", when: "Aug", stat: "$29 a sale", tone: "good" },
];

export default function ImprovesVisual() {
  return (
    <VisualCard caption="Past campaign audits">
      {/* ⚠️ STACKED ON A PHONE, TWO COLUMNS FROM sm — two columns in a 312px
          screen leaves neither the rows nor the reply enough width to read. */}
      <CardBody>
        <div className="grid gap-3 sm:grid-cols-[minmax(0,0.88fr)_minmax(0,1.12fr)] sm:gap-5">
          {/* ⚠️ gap-2, NOT space-y-1. At 4px the three campaigns read as one
              striped block; at 8px they read as three records, which is what
              they are and what the row's argument depends on. They keep their
              natural height — flex-1 stretched them into slabs. */}
          <div className="space-y-2">
          {CAMPAIGNS.map(({ name, when, stat, tone }) => (
            <div
              key={name}
              className="rounded-lg bg-card px-3 py-2.5 ring-1 ring-ink/[0.06]"
            >
              <div className="flex items-baseline justify-between gap-2">
                <p className="truncate text-[12px] font-medium text-ink">{name}</p>
                <span className="shrink-0 text-[10px] text-slate">{when}</span>
              </div>
              {/* Amber marks the one that lost money. Never red: nothing here is
                  an error, and a red row in this card would read as the product
                  failing rather than the product noticing. */}
              <p
                className={`mt-0.5 text-[11px] font-medium ${
                  tone === "warn" ? "text-amber" : "text-slate"
                }`}
              >
                {stat}
              </p>
            </div>
          ))}
        </div>

          <div className="flex flex-col justify-center sm:border-l sm:border-ink/[0.06] sm:pl-5">
          <div className="mb-1.5 flex items-center gap-2">
            <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-plum/10 ring-1 ring-plum/15">
              <BlotMark alt="" className="h-3 w-3" />
            </span>
            <span className="text-[11px] font-medium text-slate">Reading your history</span>
          </div>
          <p className="text-[12px] leading-relaxed text-ink/85">
            Summer Fresh cost $48 a sale against a $40 margin, and the only thing it
            did differently was retargeting. Gear Refresh dropped it and came in at
            $29, so the next plan starts there.
            </p>
          </div>
        </div>
      </CardBody>
    </VisualCard>
  );
}
