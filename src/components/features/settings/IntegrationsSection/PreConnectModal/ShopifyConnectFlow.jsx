"use client";

import { useState } from "react";
import usePlatformDetection from "@/hooks/onboarding/usePlatformDetection";
import ManualShopifyInput from "./ManualShopifyInput";
import ShopifyStoreFound from "./ShopifyStoreFound";

/**
 * Connect a Shopify store: look the address up, then connect what was found.
 *
 * ⚠️ NOTHING OPENS A WINDOW UNTIL THERE IS SOMEWHERE TO SEND IT. Looking a site
 * up is a round trip, and a popup opened after one is refused by the browser
 * because the click's activation has expired. That was worked around by opening
 * a blank window on the click and closing it again when the lookup came back
 * empty, so typing a non-Shopify address made a window flash open and shut for
 * nothing and left no explanation behind. Every button here that opens a popup is
 * now a real click on a result the visitor has already been shown, which is both
 * unblockable and honest about what is going to happen.
 */
export default function ShopifyConnectFlow({ defaultUrl, onContinue, onClose }) {
  const [url, setUrl] = useState(defaultUrl || "");
  const [checked, setChecked] = useState(false);
  const [inputError, setInputError] = useState(null);
  const detection = usePlatformDetection();

  const check = () => {
    const trimmed = url.trim();
    if (!trimmed) { setInputError("Enter your website address."); return; }
    const fullUrl = trimmed.match(/^https?:\/\//) ? trimmed : `https://${trimmed}`;
    try { new URL(fullUrl); } catch { setInputError("That does not look like a web address."); return; }
    setInputError(null);
    setChecked(true);
    detection.detect(fullUrl);
  };

  const startOver = () => {
    detection.reset();
    setChecked(false);
    setInputError(null);
  };

  const done = checked && !detection.detecting;
  const site = plainHost(url);

  if (done && detection.shopDomain) {
    return (
      <ShopifyStoreFound
        domain={detection.shopDomain}
        onConnect={() => onContinue({ shopUrl: detection.shopDomain })}
        onBack={startOver}
      />
    );
  }

  if (done) {
    const { problem, message } = explain(site, detection);
    return (
      <ManualShopifyInput
        problem={problem}
        message={message}
        onConnect={(shopDomain) => onContinue({ shopUrl: shopDomain })}
        onBack={startOver}
        onClose={onClose}
      />
    );
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-ink">Store URL</label>
      <input
        type="text"
        value={url}
        onChange={(e) => { setUrl(e.target.value); startOver(); }}
        onKeyDown={(e) => { if (e.key === "Enter" && url.trim() && !detection.detecting) check(); }}
        placeholder="yourbrand.com"
        className="w-full px-3 py-2 text-sm border border-slate/30 rounded-lg bg-paper text-ink placeholder:text-slate focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
        disabled={detection.detecting}
      />
      {inputError && <p className="text-xs text-apricot">{inputError}</p>}
      <button
        onClick={check}
        disabled={!url.trim() || detection.detecting}
        className="w-full px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium disabled:opacity-50 disabled:cursor-not-allowed"
      >
        {detection.detecting ? (
          <span className="flex items-center justify-center gap-2">
            <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            Checking...
          </span>
        ) : "Find my store"}
      </button>
      <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
        Cancel
      </button>
    </div>
  );
}

/** The address as somebody would say it out loud, for use in a sentence. */
function plainHost(url) {
  return String(url).trim().replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0] || "that address";
}

/**
 * What went wrong, and what to do about it.
 *
 * ⚠️ THE PROBLEM LINE ONLY CLAIMS WHAT WE ACTUALLY LEARNED. "Not a Shopify store"
 * is a statement about the site and we are entitled to it only when we read the
 * page and found no Shopify in it. A fetch that was refused tells us nothing
 * about the site, and saying otherwise once told the owner of a real store that
 * their own store did not exist.
 */
function explain(site, detection) {
  if (detection.platform === "shopify") {
    return {
      problem: null,
      message: `${site} is a Shopify store. Enter its .myshopify.com address to connect it.`,
    };
  }
  if (detection.error) {
    return {
      problem: `We couldn't read ${site} from here, which is normal for a store that blocks automated visits.`,
      message: "If it is built on Shopify, enter its .myshopify.com address to connect it.",
    };
  }
  return {
    problem: `${site} is not a Shopify store. Blot connects stores that are built on Shopify.`,
    message: "If your store is at a different address, enter its .myshopify.com address.",
  };
}
