"use client";

import { preload } from "swr";
import { CAMPAIGNS_LIST_KEY } from "@/hooks/campaign/campaignsListKey";
import { ASSETS_KEY } from "@/hooks/brand/useAssets";

/**
 * What a panel needs before it can paint, started while the pointer is still
 * travelling toward it.
 *
 * Opening a panel downloads its JavaScript chunk and fetches its data. The rail
 * expands on hover, so both can start before the click.
 *
 * ⚠️ These loaders are the same function objects ContextPanel passes to
 * `dynamic()`. One registry means a renamed panel file cannot silently prefetch
 * nothing while the panel itself still loads.
 */
export const PANEL_LOADERS = {
  campaigns: () => import("./panels/CampaignsPanel"),
  research: () => import("./panels/ResearchPanel/ResearchPanel"),
  /**
   * ⚠️ Two imports. ProductsPanel is a thin wrapper around a `lazy()` import of
   * ProductManagementPanel, so warming only the wrapper would not start the inner
   * chunk until after the click. Loading both also parallelises an unhovered click.
   */
  products: () =>
    Promise.all([
      import("./panels/ProductsPanel"),
      import("@/components/features/home/HomeAssetsPanel/ProductManagementPanel"),
    ]).then(([panel]) => panel),
  assets: () => import("./panels/CreativesPanel"),
  brandkit: () => import("./panels/BrandKitPanel"),
  landing: () => import("./panels/LandingPanel"),
  integrations: () => import("./panels/IntegrationsPanel"),
  settings: () => import("./panels/SettingsPanel"),
  docs: () => import("./panels/DocsPanel"),
};

const json = (url) => fetch(url).then((r) => r.json());

/**
 * The one request each panel blocks on, keyed EXACTLY as its hook keys it.
 *
 * ⚠️ The key and the fetcher must both match the hook. SWR caches by key, so
 * warming `/api/brand-kit` instead of `"brand-kit"` would fill a cache entry
 * nothing reads.
 *
 * Only the request the panel cannot paint without belongs here. Prefetching is
 * spending someone's bandwidth on a guess, and a hover is a weak guess: a
 * pointer crossing the rail on its way somewhere else fires every row it passes.
 */
const PANEL_DATA = {
  campaigns: () => preload(CAMPAIGNS_LIST_KEY, () => json("/api/campaigns").then((d) => d.campaigns || [])),
  assets: () => preload(ASSETS_KEY, () => json("/api/assets").then((d) => d.assets || [])),
  // These two key on a bare string their hooks declare inline rather than
  // export. Kept in step by the test in __tests__/panelWarmup.test.js, which
  // reads the literals back out of useProducts.js / useBrandKit.js.
  products: () => preload("shopify-products", () => json("/api/shopify/products").then((d) => d.products || [])),
  brandkit: () => preload("brand-kit", () => json("/api/brand-kit")),
  /**
   * The same key as brandkit on purpose. The Ad Library tab cannot search until
   * it knows what the owner sells, so the brand kit gates a slow provider call.
   * SWR dedupes by key, so it is one request either way.
   */
  research: () => preload("brand-kit", () => json("/api/brand-kit")),
};

// One warm-up per panel per page load. `import()` is already idempotent and SWR
// dedupes by key, but a rail row can fire mouseenter dozens of times while
// someone reads the names, and this keeps that from re-entering either path.
const warmed = new Set();

/**
 * Start a panel's chunk and its first request. Safe to call on every hover.
 *
 * Failures are swallowed on purpose: this is a guess about where someone is
 * going, and a guess that misses must never surface an error or poison the SWR
 * cache with a rejection the real open would then have to clear.
 */
export function warmPanel(panelId) {
  if (!panelId || warmed.has(panelId)) return;
  warmed.add(panelId);
  PANEL_LOADERS[panelId]?.().catch(() => {});
  try {
    PANEL_DATA[panelId]?.();
  } catch {
    // preload throws synchronously only if the fetcher does; either way the
    // real hook will ask again.
  }
}
