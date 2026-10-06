"use client";

import { useState } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { DONE_FOR_YOU } from "@/content/doneForYou";
import { DoneForYouModal } from "@/components/features/doneForYou/DoneForYouForm";
import { PRESS } from "../press";

/**
 * The third pricing card: we run it for you. Same frame as PricingCard so the
 * three read as one table, but no interval toggle (it is not sold at checkout)
 * and its button opens the request form instead of signup.
 *
 * ⚠️ The price line keeps PriceBlock's type sizes and reserves the same term-line
 * row, so the three buttons line up across the cards.
 */
export default function DoneForYouCard() {
  const [open, setOpen] = useState(false);

  return (
    <div className="relative flex w-full flex-col rounded-3xl border border-ink/10 bg-card/60 p-8 shadow-sm backdrop-blur-sm">
      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate">{DONE_FOR_YOU.label}</p>

      <div className="mt-4">
        <div className="flex items-end gap-x-2">
          <span className="mb-1.5 text-base text-slate">Starting at</span>
          <span className="text-5xl font-semibold leading-[1.1] text-ink">${DONE_FOR_YOU.priceFromUsd}</span>
          <span className="mb-1.5 text-base text-slate">/month</span>
        </div>
        <p className="mt-2 min-h-5 text-sm font-semibold text-plum">{DONE_FOR_YOU.pitch}</p>
      </div>

      <button
        onClick={() => setOpen(true)}
        className={`mt-6 w-full rounded-md border border-ink/20 bg-paper px-3 py-3 text-base font-medium text-ink transition-all duration-200 hover:bg-ink/5 sm:px-8 ${PRESS}`}
      >
        {DONE_FOR_YOU.cta}
      </button>

      <ul className="mt-7 space-y-3">
        {DONE_FOR_YOU.features.map((feature) => (
          <li key={feature} className="flex items-start gap-3 text-sm text-ink">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
            <span className="leading-snug">{feature}</span>
          </li>
        ))}
      </ul>

      <DoneForYouModal isOpen={open} onClose={() => setOpen(false)} origin="landing" />
    </div>
  );
}
