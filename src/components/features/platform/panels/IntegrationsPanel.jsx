"use client";

import { IntegrationsSection } from "@/components/features/settings/IntegrationsSection";

/**
 * Integrations, as a destination of its own in the rail rather than a tab inside
 * Settings.
 *
 * ⚠️ IT USED TO BE `?panel=settings&tab=integrations`. Connecting Meta, Shopify
 * and Canva is not account admin — it is the first thing an owner does and the
 * thing half the product is blocked on until it is done, so burying it three
 * clicks deep behind an avatar made the one step everything waits on the hardest
 * one to find. Every old deep link still lands here: the `/settings` shim rewrites
 * `tab=integrations` (and every OAuth return) to `?panel=integrations`.
 *
 * ⚠️ IT IS NOT IN PERSISTENT_PANELS, unlike the rail rows above it. Mounting
 * fresh is what makes the `mutate("user-integrations")` on mount mean anything —
 * a connection revoked in another tab shows as revoked the next time this opens.
 */
export default function IntegrationsPanel() {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Integrations</h2>
        <p className="mt-1 text-[12px] text-slate leading-snug">
          The accounts Blot works through. Meta is what campaigns launch to, and the rest are where your products, customers, and creative come from.
        </p>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto px-1">
        <IntegrationsSection />
      </div>
    </div>
  );
}
