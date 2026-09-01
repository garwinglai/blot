"use client";

import { useState } from "react";

/**
 * The store we found, ready to connect.
 *
 * ⚠️ IT SHOWS THE ADDRESS THEY KNOW, NOT THE ONE OAUTH NEEDS. Shopify's authorize
 * URL is built from `7fe222-36.myshopify.com`, a name most owners have never seen
 * and could not recognise as theirs. Confirming a connection against a string
 * that means nothing to the reader is not a confirmation. The myshopify domain
 * still does the work; it just does not have to be the thing on screen.
 *
 * ⚠️ THIS STEP ALSO EXISTS SO THE POPUP OPENS ON A CLICK. Looking a site up is a
 * round trip, and a browser refuses a popup opened after one because the click's
 * activation has expired. Confirming what we found is the honest way to get a
 * fresh click, and it earns its keep besides.
 */
export default function ShopifyStoreFound({ host, onConnect, onBack }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 rounded-lg border border-slate/30 px-3 py-2.5">
        <StoreIcon host={host} />
        <div className="min-w-0">
          <p className="text-xs text-slate mb-0.5">Shopify store found</p>
          <p className="text-sm font-medium text-ink break-all">{host}</p>
        </div>
      </div>
      <button
        onClick={onConnect}
        className="w-full px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium"
      >
        Connect this store
      </button>
      <button onClick={onBack} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
        Check a different address
      </button>
    </div>
  );
}

/**
 * The store's icon, or its initial.
 *
 * ⚠️ FETCHED BY THE BROWSER, NOT BY US, WHICH IS THE ONLY REASON IT WORKS. Our
 * server gets a bot challenge from stores on Cloudflare — the same block that
 * made detection need a DNS fallback — and none of these sites serve
 * /favicon.ico at the root anyway (nomohaus, allbirds and blot.dev all 404).
 * DuckDuckGo's icon service is the one lookup here that answers for all three.
 *
 * ⚠️ THE LETTER IS NOT A PLACEHOLDER FOR A SLOW IMAGE, IT IS THE ANSWER WHEN
 * THERE IS NO IMAGE. A broken-image glyph next to "Shopify store found" reads as
 * the store being wrong.
 */
function StoreIcon({ host }) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div className="w-8 h-8 shrink-0 rounded-md bg-slate/15 flex items-center justify-center">
        <span className="text-sm font-semibold text-slate uppercase">{host.charAt(0)}</span>
      </div>
    );
  }

  return (
    <img
      src={`https://icons.duckduckgo.com/ip3/${encodeURIComponent(host)}.ico`}
      alt=""
      width={32}
      height={32}
      className="w-8 h-8 shrink-0 rounded-md object-contain bg-slate/10"
      onError={() => setFailed(true)}
    />
  );
}
