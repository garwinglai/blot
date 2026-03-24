"use client";

import { useState } from "react";

export default function ManualShopifyInput({ connecting, onConnect }) {
  const [shopUrl, setShopUrl] = useState("");
  const [error, setError] = useState(null);

  const handleConnect = () => {
    const normalized = normalizeShopUrl(shopUrl);
    if (!normalized) {
      setError("Enter a valid myshopify.com URL (e.g. mystore.myshopify.com)");
      return;
    }
    setError(null);
    onConnect(normalized);
  };

  return (
    <div className="mt-3 p-4 rounded-lg border border-silver/60 bg-paper space-y-2">
      <p className="text-xs text-slate">
        We detected Shopify but need your store URL to connect:
      </p>
      <input
        type="text"
        value={shopUrl}
        onChange={(e) => { setShopUrl(e.target.value); setError(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && shopUrl.trim()) handleConnect(); }}
        placeholder="mystore.myshopify.com"
        className="w-full px-3 py-2 rounded-md border border-silver bg-paper text-ink text-sm placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
        disabled={!!connecting}
      />
      {error && <p className="text-xs text-apricot">{error}</p>}
      <button
        onClick={handleConnect}
        disabled={!!connecting || !shopUrl.trim()}
        className="w-full px-3 py-2 bg-plum text-white rounded-md hover:bg-plum/90 font-medium text-sm disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
      >
        {connecting ? "Connecting..." : "Connect"}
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
