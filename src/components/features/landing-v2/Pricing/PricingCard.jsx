"use client";

import Image from "next/image";
import { CheckIcon } from "@heroicons/react/24/solid";
import { PRICING_V2 } from "@/content/landing-v2";
import {
  PLANS,
  PRO_SIGNUP_BONUS,
  SIGNUP_GRANT,
  TOPUP_PER_CREDIT_USD,
} from "@/lib/billing/creditConfig";

const fmt = (n) => n.toLocaleString("en-US");

export default function PricingCard({ onOpenSignup }) {
  const { pro } = PLANS;
  // Value of the bonus at the à-la-carte top-up rate — what you'd otherwise pay
  // to buy these credits individually ($0.05 each).
  const bonusWorthUsd = Math.round(PRO_SIGNUP_BONUS * TOPUP_PER_CREDIT_USD);

  return (
    <div className="relative mx-auto w-full max-w-md rounded-3xl border border-ink/10 bg-white/60 p-8 shadow-sm backdrop-blur-sm">
      {/* Standout limited-time bonus pill */}
      <div className="absolute -top-3.5 left-1/2 -translate-x-1/2">
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-plum px-3.5 py-1.5 text-xs font-semibold text-cream shadow-md">
          <Image
            src="/logo/primary_white.svg"
            alt=""
            width={14}
            height={14}
            unoptimized
            className="h-3.5 w-3.5"
          />
          +{fmt(PRO_SIGNUP_BONUS)} credits
          <span className="font-medium text-cream/75">· ${bonusWorthUsd} value</span>
        </span>
      </div>

      <p className="mt-2 text-sm font-semibold uppercase tracking-[0.18em] text-slate">
        {pro.label}
      </p>

      <div className="mt-3 flex items-end gap-1.5">
        <span className="text-5xl font-semibold text-ink">${pro.priceUsd}</span>
        <span className="mb-1.5 text-base text-slate">/month</span>
      </div>

      <p className="mt-2 text-ink">
        <span className="font-semibold">{fmt(pro.monthlyGrant)} credits</span>{" "}
        every month
      </p>

      <button
        onClick={onOpenSignup}
        className="mt-6 w-full rounded-lg bg-coal px-8 py-3 text-base font-medium text-cream transition-all duration-200 hover:opacity-90"
      >
        {PRICING_V2.cta}
      </button>

      <ul className="mt-7 space-y-3">
        {PRICING_V2.features.map((feature) => (
          <li key={feature} className="flex items-start gap-3 text-sm text-ink">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
            <span className="leading-snug">{feature}</span>
          </li>
        ))}
      </ul>

      <p className="mt-6 text-center text-xs text-slate">
        {PRICING_V2.footnote.replace("{signup}", fmt(SIGNUP_GRANT))}
      </p>
    </div>
  );
}
