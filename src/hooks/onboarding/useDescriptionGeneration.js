"use client";

import { useEffect, useRef } from "react";

/**
 * Auto-generates a business description from Shopify products when the brand kit
 * has an empty description. Writes back via brandKit.updateBusiness() for auto-save.
 */
export default function useDescriptionGeneration(brandKit, shopifyHydrate, shopifyProducts) {
  const generated = useRef(false);
  // brandKit is a fresh object every render, so it can't be a dep without
  // re-firing constantly. Read it through a ref and key the effect off the two
  // fields that actually gate the generation.
  const brandKitRef = useRef(brandKit);
  brandKitRef.current = brandKit;

  useEffect(() => {
    if (generated.current) return;
    if (!shopifyHydrate) return;
    if (!shopifyProducts?.length) return;
    const kit = brandKitRef.current;
    if (kit.loading) return;

    const desc = kit.business?.business_description || "";
    if (desc.trim()) return;

    generated.current = true;
    generateDescription(kit, shopifyProducts);
  }, [brandKit.loading, brandKit.business?.business_description, shopifyHydrate, shopifyProducts]);

  return null;
}

async function generateDescription(brandKit, products) {
  try {
    const res = await fetch("/api/onboarding/generate-description", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        business_name: brandKit.business?.business_name || "",
        industry: brandKit.business?.industry || "",
        products: products.slice(0, 10),
      }),
    });
    if (res.ok) {
      const { description } = await res.json();
      if (description?.trim()) {
        brandKit.updateBusiness({ ...brandKit.business, business_description: description });
      }
    }
  } catch {}
}
