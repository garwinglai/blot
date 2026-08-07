import { priceOptionFor } from "@/lib/billing/creditConfig";
import { describePrice } from "@/lib/billing/priceDisplay";

/**
 * The price on a pricing card. Per-month headline on both intervals so the two
 * plans stay comparable and the toggle doesn't change what the big number means.
 *
 * Built to hold still when the interval flips. The struck price sits AFTER
 * "/month" rather than before the headline, so appearing it can't shove the big
 * number sideways, and the subtitle line keeps its height whether or not it has
 * text — otherwise everything below (credits, CTA, feature list) would jump. With
 * the layout stable, the swap only needs a short fade.
 */
export default function PriceBlock({ planId, interval }) {
  const option = priceOptionFor(planId, interval);
  if (!option) return null;
  const { headline, struck, discount, subtitle, savings } = describePrice(option);

  return (
    // Keyed on the interval so the fade replays on every flip.
    <div key={interval} className="mt-4 animate-price-swap">
      <div className="flex flex-wrap items-end gap-x-2">
        <span className="text-5xl font-semibold text-ink">{headline}</span>
        <span className="mb-1.5 text-base text-slate">/month</span>
        {struck ? (
          <span className="mb-1.5 text-xl font-medium text-slate/60 line-through">{struck}</span>
        ) : null}
        {/* This plan's OWN rate — 15% on Light, 16% on Pro. The toggle can only
            quote the smallest across both, so this is not that label repeated. */}
        {discount ? (
          <span className="mb-2 rounded-full bg-plum px-2.5 py-1 text-xs font-semibold text-cream">
            {discount}
          </span>
        ) : null}
      </div>
      {/* Height reserved on both intervals — see the note above. The pill carries
          the rate, this line carries the amount, so the eye gets the deal twice
          without either being the other restated. */}
      <p className="mt-1.5 min-h-5 text-sm text-slate">
        {subtitle}
        {savings ? <span className="ml-2 font-semibold text-plum">{savings}</span> : null}
      </p>
    </div>
  );
}
