"use client";

import { useState, useCallback } from "react";

/**
 * Detect platform (Shopify) from a website URL.
 * Calls POST /api/onboarding/detect-platform.
 */
export default function usePlatformDetection() {
  const [detecting, setDetecting] = useState(false);
  const [platform, setPlatform] = useState(null);
  const [shopDomain, setShopDomain] = useState(null);
  const [needsManualInput, setNeedsManualInput] = useState(false);
  const [error, setError] = useState(null);

  const detect = useCallback(async (url) => {
    setDetecting(true);
    setError(null);
    setPlatform(null);
    setShopDomain(null);
    setNeedsManualInput(false);

    let result = { platform: null, shopDomain: null, needsManualInput: false, error: null };
    try {
      const res = await fetch("/api/onboarding/detect-platform", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url }),
      });

      const data = await res.json();

      if (data.error && !data.platform) {
        setError(data.error);
        result.error = data.error;
      } else {
        setPlatform(data.platform);
        setShopDomain(data.shopDomain);
        setNeedsManualInput(data.needsManualInput || false);
        result = {
          platform: data.platform || null,
          shopDomain: data.shopDomain || null,
          needsManualInput: data.needsManualInput || false,
          error: null,
        };
      }
    } catch {
      setError("Could not check website");
      result.error = "Could not check website";
    } finally {
      setDetecting(false);
    }
    return result;
  }, []);

  const reset = useCallback(() => {
    setDetecting(false);
    setPlatform(null);
    setShopDomain(null);
    setNeedsManualInput(false);
    setError(null);
  }, []);

  return { detecting, platform, shopDomain, needsManualInput, error, detect, reset };
}
