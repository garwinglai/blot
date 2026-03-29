"use client";

import { useState } from "react";

export default function ManualShopifyInput({ message, onConnect, onClose }) {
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
    <div className="space-y-3">
      <p className="text-xs text-slate">{message}</p>
      <input
        type="text"
        value={shopUrl}
        onChange={(e) => { setShopUrl(e.target.value); setError(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && shopUrl.trim()) handleConnect(); }}
        placeholder="mystore.myshopify.com"
        className="w-full px-3 py-2 text-sm border border-slate/30 rounded-lg bg-paper text-ink placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
      />
      {error && <p className="text-xs text-apricot">{error}</p>}
      <button
        onClick={handleConnect}
        disabled={!shopUrl.trim()}
        className="w-full px-4 py-2.5 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Connect Shopify
      </button>
      <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
        Cancel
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
