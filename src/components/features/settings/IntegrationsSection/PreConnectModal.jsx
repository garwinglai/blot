"use client";

import { useState } from "react";

/**
 * Pre-connect modal that explains requirements before OAuth starts
 * Supports optional shop URL input for Shopify integration (requiresShopUrl)
 */
export default function PreConnectModal({ integration, onContinue, onClose }) {
  if (!integration?.preConnectInfo) return null;

  const { title, description, requirements, requiresShopUrl } = integration.preConnectInfo;
  const [shopUrl, setShopUrl] = useState("");
  const [shopError, setShopError] = useState(null);

  const handleContinue = () => {
    if (requiresShopUrl) {
      const normalized = normalizeShopUrl(shopUrl);
      if (!normalized) {
        setShopError("Please enter a valid myshopify.com URL (e.g. mystore.myshopify.com)");
        return;
      }
      setShopError(null);
      onContinue({ shopUrl: normalized });
    } else {
      onContinue();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-ink/50 backdrop-blur-sm" onClick={onClose} />

      <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 p-6">
        <Header title={title} onClose={onClose} />

        <p className="text-sm text-slate mb-5">{description}</p>

        <RequirementsList requirements={requirements} />

        {requiresShopUrl && (
          <ShopUrlInput value={shopUrl} onChange={setShopUrl} error={shopError} />
        )}

        <Actions
          integrationName={integration.name}
          onContinue={handleContinue}
          onClose={onClose}
          requiresShopUrl={requiresShopUrl}
        />
      </div>
    </div>
  );
}

function Header({ title, onClose }) {
  return (
    <div className="flex items-start justify-between mb-4">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      <button onClick={onClose} className="p-1 text-slate hover:text-ink">
        <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

function RequirementsList({ requirements }) {
  return (
    <div className="space-y-4 mb-6">
      {requirements.map((req, index) => (
        <div key={index} className="flex gap-3">
          <div className="flex-shrink-0 w-6 h-6 rounded-full bg-plum/10 text-plum text-sm font-medium flex items-center justify-center">
            {index + 1}
          </div>
          <div className="flex-1">
            <h3 className="text-sm font-medium text-ink">{req.title}</h3>
            <p className="text-xs text-slate mt-0.5">{req.description}</p>
            {req.link && (
              <a
                href={req.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs text-plum hover:underline mt-1"
              >
                {req.linkText}
                <ExternalLinkIcon />
              </a>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}

function ShopUrlInput({ value, onChange, error }) {
  return (
    <div className="mb-6">
      <label className="block text-sm font-medium text-ink mb-1.5">
        Store URL
      </label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="mystore.myshopify.com"
        className="w-full px-3 py-2 text-sm border border-slate/30 rounded-lg bg-paper text-ink placeholder:text-slate/50 focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
      />
      {error && <p className="text-xs text-red-500 mt-1">{error}</p>}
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

function Actions({ integrationName, onContinue, onClose, requiresShopUrl }) {
  return (
    <div className="flex flex-col gap-2">
      <button
        onClick={onContinue}
        className="w-full px-4 py-2.5 bg-plum text-white rounded-lg hover:bg-plum/90 font-medium"
      >
        {requiresShopUrl ? `Connect ${integrationName}` : `I have these — Connect ${integrationName}`}
      </button>
      <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
        {requiresShopUrl ? "Cancel" : "I'll set this up first"}
      </button>
    </div>
  );
}

function ExternalLinkIcon() {
  return (
    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
    </svg>
  );
}
