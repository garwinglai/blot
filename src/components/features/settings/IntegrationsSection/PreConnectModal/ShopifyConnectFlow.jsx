"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import usePlatformDetection from "@/hooks/onboarding/usePlatformDetection";
import { reserveOAuthPopup, closeOAuthPopup } from "@/lib/integrations/oauthPopup";
import ManualShopifyInput from "./ManualShopifyInput";

/**
 * Shopify connect flow with platform detection.
 * State machine: input → detecting → auto-connect / manual / not-found
 */
export default function ShopifyConnectFlow({ defaultUrl, onContinue, onClose }) {
  const [url, setUrl] = useState(defaultUrl || "");
  const [submitted, setSubmitted] = useState(false);
  const [inputError, setInputError] = useState(null);
  const detection = usePlatformDetection();
  const autoConnected = useRef(false);
  const reserved = useRef(null);

  /** Give back a window we opened but found no journey for. */
  const releaseReserved = useCallback(() => {
    const win = reserved.current;
    reserved.current = null;
    closeOAuthPopup(win);
  }, []);

  useEffect(() => releaseReserved, [releaseReserved]);

  /**
   * Auto-connect once detection resolves a store.
   *
   * ⚠️ THE WINDOW IS THE ONE RESERVED ON THE CLICK, NOT A NEW ONE. Opening it
   * here is what broke Shopify connect: this runs after an await, the click's
   * transient activation is long expired, and the browser refuses the popup
   * without a word — the modal closed, the card spun, and nothing else happened.
   * Detection has to finish before we know the myshopify domain, so the only way
   * to keep the gesture is to have opened the window before we went looking.
   *
   * A null `reserved` is fine and deliberate: the popup was blocked at click time
   * too, and startOAuth still has its own open-and-fall-back-to-redirect path.
   */
  useEffect(() => {
    if (detection.detecting) return;

    const resolved =
      detection.platform === "shopify" && detection.shopDomain && !detection.needsManualInput;

    if (!resolved) {
      // Manual entry, not-found and error all end in another button, and that
      // click can open its own window. This one has nowhere to go.
      releaseReserved();
      return;
    }
    if (autoConnected.current) return;

    autoConnected.current = true;
    const win = reserved.current;
    reserved.current = null;
    onContinue({ shopUrl: detection.shopDomain, popup: win });
  }, [
    detection.detecting,
    detection.platform,
    detection.shopDomain,
    detection.needsManualInput,
    onContinue,
    releaseReserved,
  ]);

  const handleSubmit = () => {
    const trimmed = url.trim();
    if (!trimmed) { setInputError("Please enter your website URL"); return; }
    const fullUrl = trimmed.match(/^https?:\/\//) ? trimmed : `https://${trimmed}`;
    try { new URL(fullUrl); } catch { setInputError("Please enter a valid URL"); return; }
    setInputError(null);
    setSubmitted(true);
    autoConnected.current = false;
    // ⚠️ HERE, INSIDE THE CLICK. See the effect above for why this cannot wait.
    reserved.current = reserveOAuthPopup("shopify_oauth");
    detection.detect(fullUrl);
  };

  const handleEdit = () => {
    detection.reset();
    setSubmitted(false);
    setInputError(null);
    autoConnected.current = false;
    releaseReserved();
  };

  const handleConnect = (shopDomain) => {
    onContinue({ shopUrl: shopDomain });
  };

  const showManual = detection.platform === "shopify" && detection.needsManualInput;
  const showNotFound = submitted && !detection.detecting && detection.platform === null && !detection.error;

  if (showManual) {
    return <ManualShopifyInput message="This is a Shopify store. Enter its .myshopify.com address to connect it." onConnect={handleConnect} onClose={onClose} />;
  }

  if (showNotFound) {
    return <ManualShopifyInput message="We couldn't find a Shopify store at that address. If your site is built on Shopify, enter its .myshopify.com address below." onConnect={handleConnect} onClose={onClose} />;
  }

  const displayError = inputError || detection.error;

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-ink">Store URL</label>
      <input
        type="text"
        value={url}
        onChange={(e) => { setUrl(e.target.value); handleEdit(); }}
        onKeyDown={(e) => { if (e.key === "Enter" && url.trim() && !detection.detecting) handleSubmit(); }}
        placeholder="yourbrand.com"
        className="w-full px-3 py-2 text-sm border border-slate/30 rounded-lg bg-paper text-ink placeholder:text-slate focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
        disabled={detection.detecting}
      />
      {displayError && <p className="text-xs text-apricot">{displayError}</p>}
      <button
        onClick={handleSubmit}
        disabled={!url.trim() || detection.detecting}
        className="w-full px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {detection.detecting ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Checking...
          </span>
        ) : "Connect Shopify"}
      </button>
      <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
        Cancel
      </button>
    </div>
  );
}
