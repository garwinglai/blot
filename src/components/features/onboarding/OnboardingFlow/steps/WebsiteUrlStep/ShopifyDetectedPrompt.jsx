"use client";

import Image from "next/image";
import { INTEGRATIONS } from "@/data/integrations";

export default function ShopifyDetectedPrompt({ connecting, oauthError, onConnect, onSkip }) {
  return (
    <div className="mt-4 p-4 rounded-lg border border-plum/20 bg-plum/5 space-y-3">
      <div className="flex items-center gap-3">
        <Image
          src={INTEGRATIONS.shopify.logo}
          alt="Shopify"
          width={28}
          height={28}
          className="opacity-70"
        />
        <div className="text-left">
          <p className="text-sm font-medium text-ink">Shopify store detected</p>
          <p className="text-xs text-slate">Connect to import products, pricing, and analytics.</p>
        </div>
      </div>
      {oauthError && <p className="text-xs text-apricot">{oauthError}</p>}
      <button
        onClick={onConnect}
        disabled={!!connecting}
        className="w-full px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {connecting ? "Connecting..." : "Connect Shopify"}
      </button>
      <button
        onClick={onSkip}
        disabled={!!connecting}
        className="w-full px-3 py-1.5 text-xs text-slate hover:text-ink transition-colors"
      >
        Skip, just analyze website
      </button>
    </div>
  );
}
