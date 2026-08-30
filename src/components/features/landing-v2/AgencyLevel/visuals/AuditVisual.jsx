"use client";

import Image from "next/image";
import { VisualCard, CardBody, Dot } from "./VisualChrome";

/**
 * The reader's page on the left, what Blot found on the right.
 *
 * ⚠️ THE PHONE IS A REAL PAGE, NOT GREY BARS. It was a wireframe, which said
 * "a page" and nothing else — and this is the card arguing Blot reads pages, so
 * showing it reading an abstraction undercut the claim. There is now a product
 * photo, a price, a button and a review row, at the size a person actually holds
 * a shop in their hand.
 *
 * ⚠️ THE PHOTO IS GENERATED, THE UI AROUND IT IS DOM. Asking an image model for
 * "a screenshot of a product page" returns garbled small text, which is the
 * worst possible flaw in this particular card. So Fal made the pack
 * (scripts/gen-agency-visuals.mjs) and everything with letters in it is real
 * markup — legible at this size, correct in both themes, and editable.
 *
 * ⚠️ EVERY CHECK ON THE RIGHT POINTS AT SOMETHING VISIBLE ON THE LEFT. Load time
 * and the buy button are above the fold in the phone; the price and the reviews
 * are below it. A reader who looks twice finds the picture and the list
 * agreeing, which is the difference between a diagram and two decorations.
 */
function PhonePage() {
  return (
    <div className="w-[146px] shrink-0 overflow-hidden rounded-xl bg-card ring-1 ring-ink/[0.08]">
      <div className="flex items-center gap-1 border-b border-ink/[0.06] px-2 py-1.5">
        <span className="h-1 w-1 rounded-full bg-ink/20" />
        <span className="truncate text-[8px] text-slate">ridgeline.co</span>
      </div>

      {/* A fixed 88px, not flex-1. Letting the photo absorb the card's spare
          height made the phone a different shape on every card size, and a phone
          that changes proportions does not read as a phone. */}
      <div className="relative h-[88px] w-full bg-ink/[0.04]">
        <Image
          src="/landing/agency/pack-hero.webp"
          alt=""
          fill
          sizes="132px"
          className="object-cover"
        />
      </div>

      <div className="space-y-1.5 p-2">
        <p className="text-[9px] font-semibold leading-tight text-ink">Trail Pack 30L</p>
        <span className="block w-full rounded bg-plum/35 py-1 text-center text-[8px] font-medium text-ink">
          Add to cart
        </span>

        <div className="relative py-0.5">
          <div className="border-t border-dashed border-amber/50" />
          <span className="absolute -top-[3px] left-1/2 -translate-x-1/2 bg-card px-1 text-[6px] uppercase tracking-wide text-amber">
            fold
          </span>
        </div>

        <p className="text-[10px] font-semibold text-ink">$128</p>
        <div className="space-y-1">
          <div className="h-1 w-full rounded-full bg-ink/[0.07]" />
          <div className="h-1 w-3/4 rounded-full bg-ink/[0.07]" />
        </div>
      </div>
    </div>
  );
}

// ⚠️ MIXED VERDICTS, ON PURPOSE. An audit that only finds faults reads as a
// sales tactic and one that only finds praise is not an audit. It is also the
// honest shape of a real result: most pages are mostly fine.
//
// ⚠️ "1.9s" IS THE ONLY NUMBER, and it is a measurement of the reader's own page
// rather than a result we are claiming. No ROAS, no lift, nothing that could be
// read as a performance promise. That rule is written down in VisualChrome.
const CHECKS = [
  { tone: "good", k: "Load time", v: "1.9s" },
  { tone: "good", k: "Buy button", v: "Above the fold" },
  { tone: "warn", k: "Price", v: "Below the fold" },
  { tone: "warn", k: "Reviews", v: "Below the fold" },
  { tone: "warn", k: "Trust badges", v: "None found" },
];

export default function AuditVisual() {
  return (
    <VisualCard caption="Brand audited">
      {/* ⚠️ justify-start IS LOAD-BEARING. CardBody centres on its MAIN axis,
          which is vertical while it is a column — flipping it to flex-row turns
          that same rule into horizontal centring, which parked the phone in the
          middle of the card with a 140px margin to its left. items-center keeps
          the vertical centring that was wanted; justify-start puts the pair back
          against the left edge. */}
      <CardBody className="flex-row items-center justify-start gap-5">
        <PhonePage />
        {/* A real gap between checks, not a spread. max-w keeps the two-word
            values from sitting alone at the left of a 300px column. */}
        <ul className="min-w-0 max-w-[210px] space-y-3">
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
