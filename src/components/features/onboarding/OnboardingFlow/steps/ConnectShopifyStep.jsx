"use client";

import { useState } from "react";
import Image from "next/image";
import { INTEGRATIONS } from "@/data/integrations";
import { useIntegrations } from "@/hooks";
import useOnboardingOAuth from "../useOnboardingOAuth";

export default function ConnectShopifyStep({ onConnect, onWebsiteUrl, onSkip }) {
  const [mode, setMode] = useState("connect"); // connect | url
  const { connecting, lastResult, error: oauthError, startOAuth } = useOnboardingOAuth();
  const { integrations } = useIntegrations();

  // Check if Shopify just connected via OAuth
  const shopifyConnected = integrations?.some((i) => i.platform === "shopify");

  // If connected after OAuth, extract shop domain and advance (only in connect mode)
  if (mode === "connect" && shopifyConnected && lastResult?.integration === "shopify" && lastResult?.success) {
    const shopInt = integrations.find((i) => i.platform === "shopify");
    const shopDomain = shopInt?.metadata?.shop_domain || shopInt?.platform_username;
    if (shopDomain) {
      onConnect(shopDomain);
      return null;
    }
  }

  return (
    <div className="text-center">
      {mode === "connect" ? (
        <ConnectMode
          connecting={connecting}
          oauthError={oauthError}
          onStartOAuth={(options) => startOAuth(INTEGRATIONS.shopify, options)}
          onSwitchToUrl={() => setMode("url")}
          onSkip={onSkip}
        />
      ) : (
        <UrlMode
          onSubmit={onWebsiteUrl}
          onBack={() => setMode("connect")}
          onSkip={onSkip}
        />
      )}
    </div>
  );
}

function ConnectMode({ connecting, oauthError, onStartOAuth, onSwitchToUrl, onSkip }) {
  const [shopUrl, setShopUrl] = useState("");
  const [shopError, setShopError] = useState(null);

  const handleConnect = () => {
    const normalized = normalizeShopUrl(shopUrl);
    if (!normalized) {
      setShopError("Enter a valid myshopify.com URL (e.g. mystore.myshopify.com)");
      return;
    }
    setShopError(null);
    onStartOAuth({ shopUrl: normalized });
  };

  return (
    <div className="space-y-3">
      <Image
        src={INTEGRATIONS.shopify.logo}
        alt="Shopify"
        width={48}
        height={48}
        className="mx-auto mb-4 opacity-60"
      />
      <h1 className="text-2xl font-semibold text-ink mb-2">Connect your store</h1>
      <p className="text-slate text-sm mb-8">
        We'll import your products, pricing, and brand details automatically.
      </p>
      <div>
        <input
          type="text"
          value={shopUrl}
          onChange={(e) => { setShopUrl(e.target.value); setShopError(null); }}
          placeholder="mystore.myshopify.com"
          className="w-full px-4 py-3 rounded-lg border border-silver bg-paper text-ink text-sm placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
        />
        {shopError && <p className="text-xs text-apricot mt-1.5 text-left">{shopError}</p>}
        {oauthError && <p className="text-xs text-apricot mt-1.5 text-left">{oauthError}</p>}
      </div>
      <button
        onClick={handleConnect}
        disabled={!!connecting || !shopUrl.trim()}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {connecting ? "Connecting..." : "Connect Shopify"}
      </button>
      <button
        onClick={onSwitchToUrl}
        className="w-full px-4 py-2 text-sm text-slate hover:text-ink transition-colors"
      >
        I don't use Shopify
      </button>
      <button
        onClick={onSkip}
        className="w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors"
      >
        Skip for now
      </button>
    </div>
  );
}

function UrlMode({ onSubmit, onBack, onSkip }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async () => {
    const trimmed = url.trim();
    if (!trimmed) {
      setError("Please enter your website URL");
      return;
    }
    // Basic URL validation — prepend https:// if missing
    const fullUrl = trimmed.match(/^https?:\/\//) ? trimmed : `https://${trimmed}`;
    try {
      new URL(fullUrl);
    } catch {
      setError("Please enter a valid URL");
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await onSubmit(fullUrl);
    } catch {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-3">
      <h1 className="text-2xl font-semibold text-ink mb-2">What's your website?</h1>
      <p className="text-slate text-sm mb-8">
        We'll analyze your site to extract brand details.
      </p>
      <div>
        <input
          type="text"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setError(null); }}
          onKeyDown={(e) => { if (e.key === "Enter" && url.trim() && !submitting) handleSubmit(); }}
          placeholder="www.yourbusiness.com"
          className="w-full px-4 py-3 rounded-lg border border-silver bg-paper text-ink text-sm placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
          disabled={submitting}
        />
        {error && <p className="text-xs text-apricot mt-1.5 text-left">{error}</p>}
      </div>
      <button
        onClick={handleSubmit}
        disabled={!url.trim() || submitting}
        className="w-full px-4 py-3 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {submitting ? "Analyzing..." : "Analyze website"}
      </button>
      <button
        onClick={onBack}
        disabled={submitting}
        className="w-full px-4 py-2 text-sm text-slate hover:text-ink transition-colors"
      >
        I use Shopify
      </button>
      <button
        onClick={onSkip}
        disabled={submitting}
        className="w-full px-4 py-2 text-sm text-slate/60 hover:text-slate transition-colors"
      >
        Skip for now
      </button>
    </div>
  );
}

function normalizeShopUrl(input) {
  if (!input) return null;
  let domain = input.trim().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  if (!domain.includes(".")) {
    domain = `${domain}.myshopify.com`;
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]*\.myshopify\.com$/.test(domain)) {
    return null;
  }
  return domain;
}
