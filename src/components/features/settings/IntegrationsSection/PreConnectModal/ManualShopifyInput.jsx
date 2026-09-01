"use client";

import { useState } from "react";
import { readShopDomain } from "@/lib/integrations/shopifyDomain";

/**
 * ⚠️ `problem` AND `message` ARE TWO DIFFERENT SENTENCES ON PURPOSE. What went
 * wrong has to read as a finding, in the colour findings use, because muted grey
 * help text under a form is invisible to somebody who has just watched a button
 * appear to do nothing. `message` is the instruction that follows it, and it
 * stands alone when there is no problem to report.
 */
export default function ManualShopifyInput({ problem, message, onConnect, onBack, onClose }) {
  const [shopUrl, setShopUrl] = useState("");
  const [error, setError] = useState(null);

  const handleConnect = () => {
    // Reading the address and explaining a bad one are the same job, so they
    // live together in lib/integrations/shopifyDomain and are tested there.
    const { domain, error: reason } = readShopDomain(shopUrl);
    if (!domain) {
      setError(reason);
      return;
    }
    setError(null);
    onConnect(domain);
  };

  return (
    <div className="space-y-3">
      {problem && <p className="text-sm text-apricot">{problem}</p>}
      <p className="text-xs text-slate">{message}</p>
      <input
        type="text"
        value={shopUrl}
        onChange={(e) => { setShopUrl(e.target.value); setError(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && shopUrl.trim()) handleConnect(); }}
        placeholder="mystore.myshopify.com"
        className="w-full px-3 py-2 text-sm border border-slate/30 rounded-lg bg-paper text-ink placeholder:text-slate focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
      />
      {error && <p className="text-xs text-apricot">{error}</p>}
      <button
        onClick={handleConnect}
        disabled={!shopUrl.trim()}
        className="w-full px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
      >
        Connect Shopify
      </button>
      {/*
        ⚠️ THE WAY BACK MATTERS MORE HERE THAN ANYWHERE ELSE IN THIS MODAL. This
        view is reached by a lookup that did not go well, and the commonest reason
        is a typo in the address on the previous screen. Without this the only
        exit was Cancel, which throws the whole modal away and makes correcting
        one character mean starting over.
      */}
      {onBack && (
        <button onClick={onBack} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
          Check a different address
        </button>
      )}
      <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
        Cancel
      </button>
    </div>
  );
}
