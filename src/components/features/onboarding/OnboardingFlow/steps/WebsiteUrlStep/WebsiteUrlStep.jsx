"use client";

import { useState, useRef, useEffect } from "react";
import { INTEGRATIONS } from "@/data/integrations";
import { useIntegrations } from "@/hooks";
import usePlatformDetection from "@/hooks/onboarding/usePlatformDetection";
import useOnboardingOAuth from "../../useOnboardingOAuth";
import UrlInput from "./UrlInput";
import ShopifyDetectedPrompt from "./ShopifyDetectedPrompt";
import ManualShopifyInput from "./ManualShopifyInput";

/**
 * Step 1: URL-first entry with automatic Shopify detection.
 *
 * State machine:
 *   input → detecting → shopify_detected → oauth → done
 *                    → not_shopify → done
 *                    → shopify_no_domain → manual_input → oauth → done
 */
export default function WebsiteUrlStep({ state, initialUrl, onConnect, onWebsiteUrl, onSkip, onResumeForward }) {
  const [websiteUrl, setWebsiteUrl] = useState(initialUrl || null);
  const detection = usePlatformDetection();
  const { connecting, lastResult, error: oauthError, startOAuth } = useOnboardingOAuth();
  const { integrations } = useIntegrations();
  const hasAdvanced = useRef(false);
  const hasAdvancedNonShopify = useRef(false);
  const hasDetected = useRef(false); // Only true after user submits URL for detection
  const [done, setDone] = useState(false);

  // After OAuth completes, advance with shop domain
  const shopifyConnected = integrations?.some((i) => i.platform === "shopify");
  useEffect(() => {
    if (shopifyConnected && lastResult?.integration === "shopify" && lastResult?.success && !hasAdvanced.current) {
      hasAdvanced.current = true;
      const shopInt = integrations.find((i) => i.platform === "shopify");
      const shopDomain = shopInt?.metadata?.shop_domain || shopInt?.platform_username;
      if (shopDomain) {
        setDone(true);
        onConnect(shopDomain, websiteUrl);
      }
    }
  }, [shopifyConnected, lastResult, integrations, onConnect, websiteUrl]);

  // After detection completes, auto-advance if not Shopify
  // Guard: only fires after user actually submits (hasDetected), not on mount with initialUrl
  useEffect(() => {
    if (!hasDetected.current) return;
    if (detection.platform === null && !detection.detecting && !detection.error && websiteUrl && !hasAdvancedNonShopify.current) {
      hasAdvancedNonShopify.current = true;
      setDone(true);
      onWebsiteUrl(websiteUrl);
    }
  }, [detection.platform, detection.detecting, detection.error, websiteUrl, onWebsiteUrl]);

  const handleUrlSubmit = async (url) => {
    // Same URL already processed — skip re-detection and re-import
    if (url === state.websiteUrl) {
      setDone(true);
      onResumeForward();
      return;
    }
    hasDetected.current = true;
    setWebsiteUrl(url);
    await detection.detect(url);
  };

  const handleShopifyOAuth = (shopDomain) => {
    startOAuth(INTEGRATIONS.shopify, { shopUrl: shopDomain || detection.shopDomain });
  };

  const handleSkipShopify = () => {
    onWebsiteUrl(websiteUrl);
  };

  if (done) return null;

  return (
    <div className="text-center">
      <h1 className="text-2xl font-semibold text-ink mb-2">What's your website?</h1>
      <p className="text-slate text-sm mb-8">
        We'll analyze your brand and import your business details.
      </p>

      <UrlInput
        initialValue={initialUrl}
        onSubmit={handleUrlSubmit}
        detecting={detection.detecting}
        error={detection.error}
        hideSubmit={!!detection.platform}
        onEdit={() => { detection.reset(); setWebsiteUrl(null); }}
      />

      {detection.platform === "shopify" && !detection.needsManualInput && (
        <ShopifyDetectedPrompt
          connecting={connecting}
          oauthError={oauthError}
          onConnect={() => handleShopifyOAuth()}
          onSkip={handleSkipShopify}
        />
      )}

      {detection.platform === "shopify" && detection.needsManualInput && (
        <ManualShopifyInput
          connecting={connecting}
          onConnect={(domain) => handleShopifyOAuth(domain)}
        />
      )}

      <button
        onClick={onSkip}
        className="mt-4 w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors"
      >
        Skip for now
      </button>
    </div>
  );
}
