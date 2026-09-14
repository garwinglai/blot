"use client";

import Image from "next/image";
import { VisualCard, CardBody, Dot } from "./VisualChrome";

/**
 * The reader's page on the left, at a size you can actually read, and what Blot
 * found on the right.
 *
 * A phone or a browser, depending on the room. The reader is auditing their own
 * shop, so showing a phone on a wide screen would make the audit feel like it's
 * about somebody else's traffic. Both frames are below; the container query at
 * the bottom picks one, shrinking to 128px below 400px to leave the checks
 * column room.
 *
 * The phone is sized to be read, not just recognized (220px): a card arguing
 * that Blot reads pages should not render its own example too small to read.
 * If a future change needs room, take it from the checks column, not the phone.
 *
 * The photo is generated (scripts/gen-agency-visuals.mjs); everything with
 * letters in it is real markup, since an image model asked for "a screenshot of
 * a product page" returns garbled small text.
 *
 * ⚠️ Every check on the right must point at something visible on the left.
 * Load time and the buy button are above the fold in the phone; price and
 * reviews are below it. Change one without the other and the list stops
 * describing the picture beside it.
 */
function PhonePage() {
  return (
    <div className="w-[128px] shrink-0 overflow-hidden rounded-xl bg-card ring-1 ring-ink/[0.08] min-[400px]:w-[168px] sm:w-[196px] md:w-[220px]">
      <div className="flex items-center gap-1.5 border-b border-ink/[0.06] px-2.5 py-2">
        <span className="h-1.5 w-1.5 rounded-full bg-ink/20" />
        <span className="truncate text-[10px] text-slate">ridgeline.co</span>
      </div>

      {/* A fixed height, not flex-1. Letting the photo absorb the card's spare
          height made the phone a different shape on every card size, and a phone
          that changes proportions does not read as a phone. */}
      <div className="relative h-[86px] w-full bg-ink/[0.04] min-[400px]:h-[112px] sm:h-[130px] md:h-[146px]">
        <Image
          src="/landing/agency/pack-hero.webp"
          alt=""
          fill
          sizes="220px"
          className="object-cover"
        />
      </div>

      <div className="space-y-2 p-2.5">
        <p className="text-[11px] font-semibold leading-tight text-ink">Trail Pack 30L</p>
        <span className="block w-full rounded bg-plum/35 py-1.5 text-center text-[10px] font-medium text-ink">
          Add to cart
        </span>

        <div className="relative py-1">
          <div className="border-t border-dashed border-amber-deep/50" />
          <span className="absolute -top-[4px] left-1/2 -translate-x-1/2 bg-card px-1.5 text-[8px] uppercase tracking-wide text-amber-deep">
            fold
          </span>
        </div>

        <p className="text-[13px] font-semibold text-ink">$128</p>
        <div className="space-y-1.5">
          <div className="h-1.5 w-full rounded-full bg-ink/[0.07]" />
          <div className="h-1.5 w-3/4 rounded-full bg-ink/[0.07]" />
        </div>
      </div>
    </div>
  );
}

/**
 * The same page in a browser window, for when the card is wide enough to show
 * one.
 *
 * ⚠️ Two frames, one page: this is ridgeline.co at two viewports, not two
 * different sites. The buy button clears the fold in both, price and reviews
 * miss it in both. A layout change that makes one frame pass a check the other
 * fails leaves the checks list describing only one of the two pictures.
 *
 * The hero is wide and the price is still below the fold on purpose. A big
 * hero image with the buy column beside it is a real, common layout mistake,
 * not a strawman.
 *
 * Swapped on a container query, like the rest of the band, because the trigger
 * is whether this card is wide enough to hold a browser window, not the
 * viewport. At 768 the tab list takes its share back and this card shows the
 * phone even on desktop.
 */
function DesktopPage() {
  return (
    <div className="w-[300px] shrink-0 overflow-hidden rounded-lg bg-card ring-1 ring-ink/[0.08] @[560px]:w-[340px]">
      <div className="flex items-center gap-2 border-b border-ink/[0.06] px-2.5 py-2">
        <span className="flex shrink-0 gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className="h-1.5 w-1.5 rounded-full bg-ink/15" />
          ))}
        </span>
        <span className="min-w-0 flex-1 truncate rounded bg-ink/[0.05] px-2 py-0.5 text-[9px] leading-relaxed text-slate">
          ridgeline.co
        </span>
      </div>

      <div className="p-2.5">
        {/* The site's own nav, which is what makes this read as a browser rather
            than as a wide phone. */}
        <div className="mb-2.5 flex items-center gap-2">
          <span className="h-2 w-10 rounded-sm bg-ink/15" />
          <span className="ml-auto flex items-center gap-1.5">
            {[12, 9, 9].map((w, i) => (
              <span key={i} style={{ width: w }} className="h-1.5 rounded-full bg-ink/[0.10]" />
            ))}
          </span>
        </div>

        <div className="flex gap-2.5">
          <div className="relative h-[104px] w-[132px] shrink-0 overflow-hidden rounded bg-ink/[0.04] @[560px]:h-[118px] @[560px]:w-[152px]">
            <Image
              src="/landing/agency/pack-hero.webp"
              alt=""
              fill
              sizes="152px"
              className="object-cover"
            />
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-[11px] font-semibold leading-tight text-ink">Trail Pack 30L</p>
            <div className="space-y-1">
              <span className="block h-1 w-full rounded-full bg-ink/[0.07]" />
              <span className="block h-1 w-4/5 rounded-full bg-ink/[0.07]" />
            </div>
            <span className="block w-full rounded bg-plum/35 py-1.5 text-center text-[10px] font-medium text-ink">
              Add to cart
            </span>
          </div>
        </div>

        <div className="relative my-2.5">
          <div className="border-t border-dashed border-amber-deep/50" />
          <span className="absolute -top-[5px] left-1/2 -translate-x-1/2 bg-card px-1.5 text-[8px] uppercase tracking-wide text-amber-deep">
            fold
          </span>
        </div>

        <div className="flex items-center gap-3">
          <p className="shrink-0 text-[13px] font-semibold text-ink">$128</p>
          <div className="min-w-0 flex-1 space-y-1">
            <span className="block h-1 w-full rounded-full bg-ink/[0.07]" />
            <span className="block h-1 w-2/3 rounded-full bg-ink/[0.07]" />
          </div>
        </div>
      </div>
    </div>
  );
}

// ⚠️ Mixed verdicts, on purpose. An audit that only finds faults reads as a
// sales tactic, and one that only finds praise is not an audit.
//
// "1.9s" is the only number, and it's a measurement of the reader's own page,
// not a result being claimed (see the no-numbers rule in VisualChrome).
const CHECKS = [
  { tone: "good", k: "Load time", v: "1.9s" },
  { tone: "good", k: "Buy button", v: "Above the fold" },
  { tone: "warn", k: "Price and reviews", v: "Below the fold" },
  { tone: "warn", k: "Trust badges", v: "None found" },
];

export default function AuditVisual() {
  return (
    <VisualCard caption="Brand audited" className="@container">
      {/* ⚠️ justify-start is load-bearing. CardBody's justify-* centers on the
          main axis, which flips to horizontal once flex-row is set here, so
          dropping justify-start would center the phone with a wide left
          margin instead of pinning it to the edge. */}
      <CardBody className="flex-row items-start justify-start gap-4 sm:gap-5 md:gap-7">
        <div className="shrink-0 @[500px]:hidden">
          <PhonePage />
        </div>
        <div className="hidden shrink-0 @[500px]:block">
          <DesktopPage />
        </div>
        <ul className="min-w-0 max-w-[240px] space-y-4">
          {CHECKS.map(({ tone, k, v }) => (
            <li key={k} className="flex items-start gap-2.5">
              <Dot tone={tone} />
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] leading-tight text-slate">{k}</span>
                <span className="block text-[13px] font-medium leading-snug text-ink">{v}</span>
              </span>
            </li>
          ))}
        </ul>
      </CardBody>
    </VisualCard>
  );
}
