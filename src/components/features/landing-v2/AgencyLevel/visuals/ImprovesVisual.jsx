"use client";

import Image from "next/image";
import { VisualCard, CardBody } from "./VisualChrome";
import BlotMark from "../../BlotMark";

/**
 * Last campaign's ads with their funnels on the left, and Blot bringing the
 * conclusion back to the user on the right.
 *
 * ⚠️ The thumbnails size off the card's own width (container query), not the
 * viewport, same as the column split below. The first size bump sits at the
 * same 500 threshold as the column split, deliberately, so the pictures only
 * grow once there is a second column to put them beside.
 *
 * The left column is pinned to a 268px floor so the reply column doesn't get
 * squeezed into wrapping several lines (84 thumb + 40 label + 32 value + gaps
 * is what the funnel bar needs).
 *
 * The funnel is per ad, stacked, not a column per metric, because that is the
 * shape the numbers actually have: everyone who saw it, then who clicked, then
 * who bought.
 *
 * "Results", not "Sales". It's Meta's own word for the objective's conversion,
 * and half of Blot's users run lead campaigns where the result is a form fill.
 *
 * ⚠️ The numbers only work because views are flat (12.4k/11.9k/12.1k). That is
 * what makes the fanned-out clicks and results attributable to the creative.
 * Uneven views would let a reader blame under-delivery instead.
 *
 * It ends in a question, deliberately. Blot does not act on what it learns; it
 * comes back and asks, the same human-in-the-loop gate every campaign change
 * goes through. A reply here must not claim an autonomy the product doesn't
 * have.
 *
 * The gutter mark and bare prose are the Showcase's convention (the real chat
 * has no avatar or bubble, see ChatMessage.jsx and ShowcaseAvatar).
 *
 * The two replies are not buttons and must not look like them. They are flat,
 * with no ring and no hover, because a control that does nothing on press is
 * worse than no control. They show that an answer is expected, not collect one.
 */
const METRICS = [
  ["Views", "views", "v"],
  ["Clicks", "clicks", "c"],
  ["Results", "results", "r"],
];

const ADS = [
  { src: "ad-3", views: "12.4k", clicks: "486", results: "22", v: 100, c: 100, r: 100 },
  { src: "ad-5", views: "11.9k", clicks: "402", results: "17", v: 96, c: 83, r: 77 },
  { src: "ad-6", views: "12.1k", clicks: "168", results: "4", v: 98, c: 35, r: 18, weak: true },
];

function Funnel({ ad }) {
  return (
    <div className="min-w-0 flex-1 space-y-2">
      {METRICS.map(([label, key, pctKey]) => (
        <div key={label} className="flex items-center gap-2">
          <span className="w-[40px] shrink-0 text-[10px] leading-none text-slate">{label}</span>
          <span className="h-1.5 min-w-0 flex-1 rounded-full bg-ink/[0.07]">
            <span
              style={{ width: `${ad[pctKey]}%` }}
              className="block h-full rounded-full bg-plum/50"
            />
          </span>
          <span className="w-[32px] shrink-0 text-right text-[11px] font-medium leading-none text-ink">
            {ad[key]}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function ImprovesVisual() {
  return (
    <VisualCard caption="Your last campaign, ad by ad" className="@container">
      {/* A container query, not a breakpoint, because this card's width does
          not track the viewport (at md the tab list takes its share back). The
          threshold queries the container's content width (container-type:
          inline-size), which already has the card's own padding subtracted, so
          500 is 258 left column + 24 gap + 24 rule + ~200 for the reply. */}
      <CardBody className="gap-5 @[500px]:flex-row @[500px]:items-start @[500px]:gap-6">
        <div className="space-y-3.5 @[500px]:w-[258px] @[500px]:shrink-0 @[560px]:w-[268px]">
          {ADS.map((ad) => (
            <div key={ad.src} className="flex items-center gap-3">
              <div
                className={`relative h-[60px] w-[60px] shrink-0 overflow-hidden rounded-md bg-ink/[0.04] @[500px]:h-[72px] @[500px]:w-[72px] @[560px]:h-[84px] @[560px]:w-[84px] ${
                  ad.weak ? "opacity-45" : ""
                }`}
              >
                <Image
                  src={`/landing/agency/${ad.src}.webp`}
                  alt=""
                  fill
                  sizes="84px"
                  className="object-cover"
                />
              </div>
              <Funnel ad={ad} />
            </div>
          ))}
        </div>

        <div className="flex min-w-0 flex-1 gap-2.5 @[500px]:border-l @[500px]:border-ink/[0.06] @[500px]:pl-6">
          <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-plum/10 ring-1 ring-plum/15">
            <BlotMark alt="" className="h-3.5 w-3.5" />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <p className="mb-1 text-[10px] font-medium text-slate">Blot</p>
            <p className="text-[12px] leading-relaxed text-ink/85 md:text-[13px]">
              Same reach on all three, so this is not targeting. The two that sold show the pack
              being worn. Want the next set built around people, and the catalogue frames dropped?
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5" aria-hidden="true">
              {["Do it", "Show me first"].map((t) => (
                <span
                  key={t}
                  className="rounded-full bg-ink/[0.06] px-2.5 py-1 text-[11px] leading-none text-slate"
                >
                  {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </CardBody>
    </VisualCard>
  );
}
