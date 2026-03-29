"use client";

import { useState, useEffect, useRef } from "react";

/**
 * Collects brand data from 3 async sources for the brand source resolution step.
 *
 *   brandImport done  → fetch /api/brand-kit  → website { colors, fonts }
 *   shopifyHydrate done → read result.brand   → shopify { colors }
 *   canvaBrandData set  → read directly       → canva { colors, fonts }
 *   logos: fetch /api/assets, classify by source_url domain
 */
export default function useBrandSourceCollection(brandImport, shopifyHydrate, canvaBrandData) {
  const [brandSources, setBrandSources] = useState({ website: null, shopify: null, canva: null });
  const websiteFetched = useRef(false);
  const logosFetchedFor = useRef(new Set());
  const [fetchingWebsite, setFetchingWebsite] = useState(false);
  const [fetchingLogos, setFetchingLogos] = useState(false);

  // Website: brand import completes (or already completed in prior session) → fetch brand-kit for colors/fonts
  const importReady = brandImport?.status === "done" || brandImport?.status === "idle";
  useEffect(() => {
    if (!importReady || websiteFetched.current) return;
    websiteFetched.current = true;
    setFetchingWebsite(true);

    (async () => {
      try {
        const res = await fetch("/api/brand-kit");
        if (!res.ok) return;
        const data = await res.json();
        const colors = data.brand_colors;
        const fonts = data.typography_styles;
        const hasColors = colors?.primary?.[0]?.hex || colors?.secondary?.[0]?.hex;
        const hasFonts = fonts?.values?.length > 0;
        if (hasColors || hasFonts) {
          setBrandSources((prev) => ({ ...prev, website: { ...prev.website, colors: hasColors ? colors : null, fonts: hasFonts ? fonts : null } }));
        }
      } catch (e) {
        console.warn("[useBrandSourceCollection] Failed to fetch brand-kit:", e.message);
      } finally {
        setFetchingWebsite(false);
      }
    })();
  }, [importReady]);

  // Shopify: hydration completes → read colors from result
  useEffect(() => {
    if (shopifyHydrate?.status !== "done") return;
    const shopifyColors = shopifyHydrate.result?.brand?.shopifyColors;
    if (shopifyColors?.primary?.[0]?.hex || shopifyColors?.secondary?.[0]?.hex) {
      setBrandSources((prev) => ({ ...prev, shopify: { ...prev.shopify, colors: shopifyColors } }));
    }
  }, [shopifyHydrate?.status, shopifyHydrate?.result]);

  // Canva: data set by ConnectCanvaStep
  useEffect(() => {
    if (!canvaBrandData) return;
    const hasColors = canvaBrandData.colors?.primary?.[0]?.hex || canvaBrandData.colors?.secondary?.[0]?.hex;
    const hasFonts = canvaBrandData.fonts?.length > 0;
    if (hasColors || hasFonts) {
      setBrandSources((prev) => ({ ...prev, canva: { colors: hasColors ? canvaBrandData.colors : null, fonts: hasFonts ? canvaBrandData.fonts : null } }));
    }
  }, [canvaBrandData]);

  // Logos: re-fetch assets each time a NEW source completes (or on mount if prior import data exists)
  useEffect(() => {
    const newDone = [];
    if (importReady && !logosFetchedFor.current.has("brand")) newDone.push("brand");
    if (shopifyHydrate?.status === "done" && !logosFetchedFor.current.has("shopify")) newDone.push("shopify");
    if (newDone.length === 0) return;
    newDone.forEach((k) => logosFetchedFor.current.add(k));
    setFetchingLogos(true);

    (async () => {
      try {
        const res = await fetch("/api/assets");
        if (!res.ok) return;
        const { assets } = await res.json();
        const logos = (assets || []).filter((a) => a.is_logo && a.url);
        if (logos.length > 0) {
          setBrandSources((prev) => {
            const next = { ...prev };
            logos.forEach((logo) => {
              const isShopify = logo.source_url && (logo.source_url.includes("shopify") || logo.source_url.includes("cdn.shopify"));
              const key = isShopify ? "shopify" : "website";
              next[key] = { ...next[key], logo: { url: logo.url, assetId: logo.id } };
            });
            return next;
          });
        }
      } catch (e) {
        console.warn("[useBrandSourceCollection] Failed to fetch logos:", e.message);
      } finally {
        setFetchingLogos(false);
      }
    })();
  }, [importReady, shopifyHydrate?.status]);

  const importDone = !brandImport || brandImport.status === "done" || brandImport.status === "error" || brandImport.status === "idle";
  const hydrateDone = !shopifyHydrate || shopifyHydrate.status === "done" || shopifyHydrate.status === "error";

  // Cover the gap between importDone flipping true and the internal fetch effects running
  const websiteFetchPending = importReady && !websiteFetched.current;
  const logoFetchPending =
    (importReady && !logosFetchedFor.current.has("brand")) ||
    (shopifyHydrate?.status === "done" && !logosFetchedFor.current.has("shopify"));
  const loading = !importDone || !hydrateDone || fetchingWebsite || fetchingLogos || websiteFetchPending || logoFetchPending;

  const sourceStatus = {
    website: !brandImport ? "skipped"
      : importReady ? (fetchingWebsite ? "fetching" : websiteFetched.current ? "done" : "fetching")
      : "waiting",
    shopify: !shopifyHydrate ? "skipped"
      : shopifyHydrate.status === "done" || shopifyHydrate.status === "error" ? "done"
      : "waiting",
    canva: canvaBrandData ? "done" : "skipped",
    logos: fetchingLogos ? "fetching"
      : logosFetchedFor.current.size > 0 ? "done"
      : (importReady || shopifyHydrate?.status === "done") ? "fetching"
      : "waiting",
  };

  return { brandSources, loading, sourceStatus };
}
