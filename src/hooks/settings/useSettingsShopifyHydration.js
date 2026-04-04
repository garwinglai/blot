"use client";

import { useCallback, useMemo } from "react";
import { mutate } from "swr";
import useNDJSONStream from "@/hooks/useNDJSONStream";

/**
 * Shopify hydration for Settings flow.
 * Same as onboarding hydration but passes mode: "settings"
 * so brand conflicts are returned instead of auto-saved.
 */
export default function useSettingsShopifyHydration() {
  const stream = useNDJSONStream("/api/onboarding/shopify-hydrate");

  const startHydration = useCallback(() => {
    stream.start({ mode: "settings" }, ["assets"]);
  }, [stream.start]);

  const brandConflict = useMemo(() => {
    if (!stream.result?.brand?.conflict) return null;
    return {
      shopify: stream.result.brand.shopifyBrand,
      existing: stream.result.brand.existingBrand,
    };
  }, [stream.result]);

  const resolveBrandConflict = useCallback(async ({ useShopifyColors, useShopifyLogo }) => {
    const promises = [];

    if (useShopifyColors && brandConflict?.shopify?.colors) {
      const { primary, secondary } = brandConflict.shopify.colors;
      promises.push(
        fetch("/api/brand-kit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            brand_colors: {
              primary: primary ? [{ hex: primary }] : [],
              secondary: secondary ? [{ hex: secondary }] : [],
            },
          }),
        })
      );
    }

    if (useShopifyLogo && brandConflict?.shopify?.logoUrl) {
      promises.push(
        fetch("/api/assets/save-shopify-logo", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ logoUrl: brandConflict.shopify.logoUrl }),
        })
      );
    }

    if (promises.length > 0) {
      await Promise.allSettled(promises);
      mutate("brand-kit");
      mutate("assets");
      mutate("shopify-products");
    }
  }, [brandConflict]);

  return {
    status: stream.status === "streaming" ? "hydrating" : stream.status,
    progress: stream.progress,
    error: stream.error,
    result: stream.result,
    brandConflict,
    startHydration,
    resolveBrandConflict,
  };
}
