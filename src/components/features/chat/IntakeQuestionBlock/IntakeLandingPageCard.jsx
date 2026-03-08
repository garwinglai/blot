"use client";

import { useState, useEffect, useCallback } from "react";
import { ChatBubbleLeftIcon, CheckCircleIcon, ExclamationCircleIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import UrlInputOption from "./UrlInputOption";

// Matches a real TLD (2+ alpha chars) after a dot, e.g. example.com, shop.co.uk
const VALID_HOST_RE = /\.[a-z]{2,}$/i;

function isValidUrl(str) {
  if (!str?.trim()) return false;
  try {
    const url = new URL(str.startsWith("http") ? str : `https://${str}`);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    // Reject IP-only, dotless hosts, and fake TLDs like "a.b"
    return VALID_HOST_RE.test(url.hostname);
  } catch { return false; }
}

/**
 * Landing page card with two modes:
 * 1. Direct all traffic to a single URL
 * 2. Route traffic to per-product URLs (shown when products were selected)
 */
export default function IntakeLandingPageCard({
  websiteUrl,
  products = [],
  selected,
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
}) {
  // Track which option is visually active (independent of committed selection)
  const [activeOption, setActiveOption] = useState(() => {
    if (selected?.id === "lp_website") return "website";
    if (selected?.id === "lp_custom") return "custom";
    if (selected?.id === "lp_products") return "products";
    if (selected?.id === "chat_more") return "chat";
    return null;
  });
  const [mode, setMode] = useState(() => selected?.mode === "products" ? "products" : null);
  const [productUrls, setProductUrls] = useState(() => {
    const init = {};
    products.forEach((p) => { init[p.id] = ""; });
    if (selected?.mode === "products" && selected.productUrls) {
      selected.productUrls.forEach((pu) => { init[pu.productId] = pu.url; });
    }
    return init;
  });
  const [customUrl, setCustomUrl] = useState(() => selected?.isCustom ? selected.label : "");
  const [error, setError] = useState(null);

  // Left arrow to go back
  const handleKeyDown = useCallback(
    (e) => {
      if (disabled) return;
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") { e.preventDefault(); onPrev?.(); }
    },
    [disabled, onPrev]
  );
  useEffect(() => {
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  const handleSelectWebsite = () => {
    if (disabled) return;
    setActiveOption("website");
    onSelect({ id: "lp_website", label: websiteUrl, mode: "single" });
  };

  const handleCustomUrlSubmit = (resolvedUrl) => {
    if (disabled) return;
    setActiveOption("custom");
    onSelect({ id: "lp_custom", label: resolvedUrl, mode: "single", isCustom: true });
  };

  const handleProductUrlsContinue = () => {
    const missing = products.filter((p) => !productUrls[p.id]?.trim());
    if (missing.length > 0) {
      setError(`All product URLs must be filled in (${missing.length} missing)`);
      return;
    }
    const invalid = products.filter((p) => !isValidUrl(productUrls[p.id]));
    if (invalid.length > 0) {
      setError(`${invalid.length} URL${invalid.length !== 1 ? "s are" : " is"} not valid. Please enter full URLs (e.g. https://example.com)`);
      return;
    }
    setError(null);
    const normalize = (s) => { try { return new URL(s.startsWith("http") ? s : `https://${s}`).href; } catch { return s; } };
    const urls = products.map((p) => ({
      productId: p.id, productName: p.name, productImage: p.url,
      url: normalize(productUrls[p.id].trim()),
    }));
    setActiveOption("products");
    onSelect({
      id: "lp_products",
      label: `${products.length} product URL${products.length !== 1 ? "s" : ""}`,
      mode: "products", productUrls: urls,
    });
  };

  const optionNumber = { website: 1, typeUrl: websiteUrl ? 2 : 1, products: websiteUrl ? 3 : 2 };

  return (
    <div className="flex flex-col gap-3">
      {/* Section: Direct all traffic */}
      <SectionLabel>Direct all traffic to</SectionLabel>

      {websiteUrl && (
        <OptionButton index={optionNumber.website} onClick={handleSelectWebsite} disabled={disabled} isSelected={activeOption === "website"}>
          <span className="text-[14px] font-medium leading-snug text-ink truncate">{websiteUrl}</span>
          <span className="text-[12px] leading-snug text-slate/70">Your main website</span>
        </OptionButton>
      )}

      <UrlInputOption
        index={optionNumber.typeUrl}
        value={customUrl}
        onChange={setCustomUrl}
        onSubmit={handleCustomUrlSubmit}
        onFocus={() => setActiveOption("custom")}
        isFocused={activeOption === "custom"}
        isSelected={activeOption === "custom" && selected?.id === "lp_custom"}
        disabled={disabled}
        placeholder="Type a URL"
        onRegisterInput={() => {}}
      />

      {/* Section: Per-product URLs */}
      <SectionLabel>Route traffic directly to products</SectionLabel>

      <button
        type="button"
        onClick={() => { setMode(mode === "products" ? null : "products"); setActiveOption("products"); setError(null); }}
        disabled={disabled}
        className={`
          flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
          ${activeOption === "products" ? "border-plum/40 bg-slate/5" : "border-transparent hover:border-plum/40 hover:bg-slate/5"}
          ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}
        `}
      >
        <span className={`
          w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5
          ${activeOption === "products" ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
        `}>
          {optionNumber.products}
        </span>
        <div className="flex flex-col gap-0.5">
          <span className="text-[14px] font-medium leading-snug text-ink">
            Link each product to its own page
          </span>
          <span className="text-[12px] leading-snug text-slate/70">
            Each product links to its own URL
          </span>
        </div>
      </button>

      {mode === "products" && (
        <div className="ml-9 flex flex-col gap-2">
          {products.map((p) => (
            <ProductUrlRow
              key={p.id}
              product={p}
              value={productUrls[p.id] || ""}
              onChange={(val) => {
                setProductUrls((prev) => ({ ...prev, [p.id]: val }));
                setError(null);
              }}
              disabled={disabled}
            />
          ))}
          {error && <p className="text-[12px] text-red-500">{error}</p>}
          <Button variant="primary" size="sm" onClick={handleProductUrlsContinue} disabled={disabled}>
            Continue
          </Button>
        </div>
      )}

      {/* Chat more about this */}
      <button
        type="button"
        onClick={() => { setActiveOption("chat"); onChatAbout?.(); }}
        disabled={disabled}
        className="flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border border-transparent hover:border-plum/40 hover:bg-slate/5 cursor-pointer"
      >
        <span className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${activeOption === "chat" ? "bg-ink" : ""}`}>
          <ChatBubbleLeftIcon className={`w-4 h-4 shrink-0 ${activeOption === "chat" ? "text-paper" : "text-slate/50"}`} />
        </span>
        <span className="text-[14px] text-slate/70">Chat more about this</span>
      </button>
    </div>
  );
}

function SectionLabel({ children }) {
  return (
    <span className="text-[12px] text-slate/50 uppercase tracking-wide px-1">
      {children}
    </span>
  );
}

function OptionButton({ index, onClick, disabled, isSelected, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`
        group flex items-start gap-3 px-3 py-2.5 rounded-lg text-left transition-colors border
        border-transparent hover:border-plum/40 hover:bg-slate/5
        ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"}
      `}
    >
      <span className={`
        w-6 h-6 rounded-full border flex items-center justify-center shrink-0 text-xs font-medium mt-0.5
        ${isSelected ? "bg-ink text-paper border-ink" : "border-slate/30 text-slate/70"}
      `}>
        {index}
      </span>
      <div className="flex flex-col gap-0.5 min-w-0 flex-1">{children}</div>
    </button>
  );
}

function ProductUrlRow({ product, value, onChange, disabled }) {
  const trimmed = value?.trim();
  const valid = trimmed ? isValidUrl(trimmed) : null; // null = empty, true/false = has input

  return (
    <div className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border bg-slate/3 ${valid === false ? "border-red-300" : "border-slate/10"}`}>
      <img src={product.url} alt={product.name} className="w-8 h-8 rounded object-cover shrink-0" />
      <span className="text-[12px] text-ink truncate w-20 shrink-0">{product.name}</span>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="https://..."
        disabled={disabled}
        className="flex-1 min-w-0 text-[13px] text-ink bg-paper border border-slate/20 rounded px-2 py-1 outline-none focus:ring-1 focus:ring-plum/30 placeholder:text-slate/40"
      />
      {valid === true && <CheckCircleIcon className="w-4 h-4 text-emerald-500 shrink-0" />}
      {valid === false && <ExclamationCircleIcon className="w-4 h-4 text-red-400 shrink-0" />}
    </div>
  );
}
