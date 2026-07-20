"use client";

import Image from "next/image";
import { CheckIcon } from "@heroicons/react/24/solid";
import { PRICING_V2 } from "@/content/landing-v2";
import { PLANS, PRO_SIGNUP_BONUS, TOPUP_PER_CREDIT_USD } from "@/lib/billing/creditConfig";

const fmt = (n) => n.toLocaleString("en-US");

export default function PricingCard({ plan, onOpenSignup }) {
  const config = PLANS[plan.planId];
  const featured = !!plan.featured;
  // Pro-only upgrade bonus, valued at the à-la-carte top-up rate ($0.005/credit).
  const bonusWorthUsd = Math.round(PRO_SIGNUP_BONUS * TOPUP_PER_CREDIT_USD);

  return (
    <div
      className={`relative flex w-full flex-col rounded-3xl border p-8 shadow-sm backdrop-blur-sm ${
        featured ? "border-plum/40 bg-white/80" : "border-ink/10 bg-white/60"
      }`}
    >
      {featured && (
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
      )}

      <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate">{config.label}</p>
      <p className="mt-1 text-sm text-slate">{plan.badge}</p>

      <div className="mt-4 flex items-end gap-1.5">
        <span className="text-5xl font-semibold text-ink">${config.priceUsd}</span>
        <span className="mb-1.5 text-base text-slate">/month</span>
      </div>

      <p className="mt-2 text-ink">
        <span className="font-semibold">{fmt(config.monthlyGrant)} credits</span> every month
      </p>

      <button
        onClick={onOpenSignup}
        className="mt-6 w-full rounded-lg bg-coal px-8 py-3 text-base font-medium text-cream transition-all duration-200 hover:opacity-90"
      >
        {PRICING_V2.cta}
      </button>

      <ul className="mt-7 space-y-3">
        {[...plan.useCases, ...PRICING_V2.sharedFeatures].map((feature) => (
          <li key={feature} className="flex items-start gap-3 text-sm text-ink">
            <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-plum" />
            <span className="leading-snug">{feature}</span>
          </li>
        ))}
      </ul>

      <div className="mt-6 border-t border-ink/10 pt-5">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-slate">
          {PRICING_V2.models.label}
        </p>
        <div className="mt-3 space-y-1.5">
          {PRICING_V2.models.groups.map((group) => (
            <div key={group.kind} className="flex flex-wrap items-baseline gap-x-2 text-sm">
              <span className="text-xs font-medium uppercase tracking-wide text-slate">
                {group.kind}
              </span>
              <span className="font-medium text-ink">{group.names.join(" · ")}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
