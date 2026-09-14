"use client";

import { IntegrationsSection } from "@/components/features/settings/IntegrationsSection";

/**
 * Integrations, as a destination of its own in the rail rather than a tab inside
 * Settings. The `/settings` shim rewrites `tab=integrations` and OAuth returns
 * to `?panel=integrations`.
 *
 * ⚠️ Not in PERSISTENT_PANELS. Mounting fresh runs IntegrationsSection's
 * `mutate("user-integrations")`, so a connection revoked in another tab shows
 * as revoked the next time this opens.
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
