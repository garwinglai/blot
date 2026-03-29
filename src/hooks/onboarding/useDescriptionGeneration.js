"use client";

import { useEffect, useRef } from "react";

/**
 * Auto-generates a business description from Shopify products when the brand kit
 * has an empty description. Writes back via brandKit.updateBusiness() for auto-save.
 */
export default function useDescriptionGeneration(brandKit, shopifyHydrate, shopifyProducts) {
  const generated = useRef(false);

  useEffect(() => {
    if (generated.current) return;
    if (!shopifyHydrate) return;
    if (!shopifyProducts?.length) return;
    if (brandKit.loading) return;

    const desc = brandKit.business?.business_description || "";
    if (desc.trim()) return;

    generated.current = true;
    generateDescription(brandKit, shopifyProducts);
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
