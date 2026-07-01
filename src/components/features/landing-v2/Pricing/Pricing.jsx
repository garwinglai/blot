import { PRICING_V2 } from "@/content/landing-v2";
import PricingCard from "./PricingCard";

export default function PricingV2({ onOpenSignup }) {
  return (
    <section
      id="pricing"
      className="relative z-20 scroll-mt-24 bg-paper px-6 py-20 md:py-28"
    >
      <div className="mx-auto max-w-2xl text-center">
        <p className="text-sm font-semibold uppercase tracking-[0.2em] text-slate">
          {PRICING_V2.eyebrow}
        </p>
        <h2 className="mt-3 text-3xl md:text-4xl font-semibold text-ink tracking-[-0.02em]">
          {PRICING_V2.heading}
        </h2>
      </div>

      <div className="mt-12">
        <PricingCard onOpenSignup={onOpenSignup} />
      </div>
    </section>
  );
}
