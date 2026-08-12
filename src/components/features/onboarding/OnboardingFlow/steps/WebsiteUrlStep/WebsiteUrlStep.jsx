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
 *
 * `autoSubmitUrl` is a website the user already gave us on the landing page. We
 * press Continue on their behalf: the question is answered, so asking it again
 * is a step that exists only to be clicked through. Everything downstream is the
 * ordinary path — Shopify stores still stop here for the connect prompt.
 */
export default function WebsiteUrlStep({ state, initialUrl, autoSubmitUrl, onConnect, onWebsiteUrl, onSkip, onResumeForward }) {
  const [websiteUrl, setWebsiteUrl] = useState(initialUrl || null);
  const detection = usePlatformDetection();
  const { connecting, lastResult, error: oauthError, startOAuth } = useOnboardingOAuth();
  const { integrations } = useIntegrations();
  const hasAdvanced = useRef(false);
  const didAutoDetect = useRef(false);
  // Tracks whether the in-flight detection started silently on mount (so we
  // don't disable the URL input or block the back-nav UX). User-triggered
  // submits flip this to false so the input properly disables during fetch.
  const [isAutoDetecting, setIsAutoDetecting] = useState(false);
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

  // Auto-detect on mount when a URL is already present (user is back-navving
  // to step 1). Re-surfaces the Shopify prompt without forcing the user to
  // re-submit. Runs silently — UrlInput stays editable.
  useEffect(() => {
    if (didAutoDetect.current) return;
    if (autoSubmitUrl) return; // the full submit below covers detection
    if (!initialUrl) return;
    didAutoDetect.current = true;
    setIsAutoDetecting(true);
    detection.detect(initialUrl).finally(() => setIsAutoDetecting(false));
  }, [initialUrl, detection, autoSubmitUrl]);

  const handleUrlSubmit = async (url) => {
    // Same URL already processed — skip re-detection and re-import
    if (url === state.websiteUrl) {
      setDone(true);
      onResumeForward();
      return;
    }
    setWebsiteUrl(url);
    // Decide directly off the awaited result. Reading detection.platform from
    // closure-captured state would race because React hasn't re-rendered yet.
    const result = await detection.detect(url);
    if (result.error) return; // UrlInput surfaces the error
    if (result.platform === "shopify") return; // ShopifyDetectedPrompt renders
    setDone(true);
    onWebsiteUrl(url);
  };

  // Press Continue for the user on the URL they gave us on the landing page.
  // Deliberately runs the same handler a click would, so the Shopify branch,
  // the error surface, and the advance all behave identically.
  const didAutoSubmit = useRef(false);
  useEffect(() => {
    if (didAutoSubmit.current) return;
    if (!autoSubmitUrl) return;
    didAutoSubmit.current = true;
    didAutoDetect.current = true;
    handleUrlSubmit(autoSubmitUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSubmitUrl]);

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
        detecting={detection.detecting && !isAutoDetecting}
        error={detection.error}
        hideSubmit={!!detection.platform}
        onEdit={() => { detection.reset(); setWebsiteUrl(null); didAutoDetect.current = true; }}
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

      {detection.platform !== "shopify" && (
        <button
          onClick={onSkip}
          className="mt-4 w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors"
        >
          Skip for now
        </button>
      )}
    </div>
  );
}
