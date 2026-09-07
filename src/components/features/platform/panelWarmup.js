"use client";

import { preload } from "swr";
import { CAMPAIGNS_LIST_KEY } from "@/hooks/campaign/campaignsListKey";
import { ASSETS_KEY } from "@/hooks/brand/useAssets";

/**
 * What a panel needs before it can paint, started while the pointer is still
 * travelling toward it.
 *
 * ⚠️ A PANEL OPEN USED TO START BOTH SLOW THINGS ON THE CLICK. Opening a panel
 * downloads its JavaScript chunk AND asks the server for its data, and neither
 * began until the button fired — so every first open cost a chunk fetch plus a
 * round trip, in series, with a skeleton over the top of it. The rail expands on
 * hover, which means we learn where someone is going a few hundred milliseconds
 * before they get there, and that was going to waste.
 *
 * ⚠️ THE LOADERS HERE ARE THE SAME FUNCTION OBJECTS ContextPanel PASSES TO
 * `dynamic()`, ON PURPOSE. Prefetching a DIFFERENT `() => import(…)` of the same
 * path would still warm webpack's module cache, but keeping one registry is what
 * stops a renamed panel file from silently prefetching nothing while the panel
 * itself carries on loading — the failure would be invisible, because the only
 * symptom is the latency coming back.
 */
export const PANEL_LOADERS = {
  campaigns: () => import("./panels/CampaignsPanel"),
  research: () => import("./panels/ResearchPanel/ResearchPanel"),
  /**
   * ⚠️ TWO IMPORTS, AND THE SECOND ONE IS THE POINT. ProductsPanel is a thin
   * wrapper whose real content is a `lazy()` import of ProductManagementPanel, so
   * warming only the wrapper warmed almost nothing: the inner chunk did not start
   * until the wrapper had rendered, which is after the click. Measured on the dev
   * server, Products was the one panel hover did not help (322ms cold vs 348ms
   * hovered, while Brand/Landing/Integrations went 325ms -> 48ms). Loading both
   * together also makes the un-hovered click parallel instead of serial.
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
 * ⚠️ THE KEY AND THE FETCHER BOTH HAVE TO MATCH THE HOOK OR THIS IS A WASTED
 * REQUEST. SWR caches by key, so `"brand-kit"` warmed here is only read by a
 * hook that also asks for `"brand-kit"` — warming `/api/brand-kit` instead would
 * fill a cache entry nothing ever reads, and cost a round trip to do it.
 *
 * Only the request the panel cannot paint without belongs here. Prefetching is
 * spending someone's bandwidth on a guess, and a hover is a weak guess: a
 * pointer crossing the rail on its way somewhere else fires every row it passes.
 *
 * ⚠️ MEASURED 2026-09-05: THE CHUNK IS THE WIN HERE, NOT THIS. The workspace
 * shell already fetches /api/brand-kit, /api/shopify/products, /api/assets and
 * /api/campaigns on page load, before any hover — so for those four this preload
 * finds a filled cache and fires nothing. It is not wasted (it dedupes onto a
 * still-in-flight request when someone hovers within the first second, and it
 * becomes load-bearing the day the shell stops fetching eagerly, which it should)
 * but do not expect it to move a number today. What moved the number was
 * PANEL_LOADERS: ~325ms cold to ~48ms hovered on the dev server.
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
   * ⚠️ THE SAME KEY AS brandkit, AND IT IS NOT A DUPLICATE. The Ad Library tab
   * cannot search until it knows what the owner sells, so the brand kit sits in
   * FRONT of a ~7s provider call rather than in front of a render — every
   * millisecond it costs is a millisecond that call has not started. SWR dedupes
   * by key, so warming it from two rails is one request either way.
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
