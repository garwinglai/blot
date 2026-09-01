"use client";

/**
 * The store we found, and a button to connect it.
 *
 * ⚠️ THIS STEP EXISTS SO THE POPUP OPENS ON A CLICK. Looking a site up is a round
 * trip, and a browser refuses a popup opened after one because the click's
 * activation has expired. Confirming what we found is the honest way to get a
 * fresh click, and it earns its keep besides: the myshopify address is rarely the
 * one the owner knows their store by, so showing it before we hand them to
 * Shopify is the difference between connecting a store and connecting something.
 */
export default function ShopifyStoreFound({ domain, onConnect, onBack }) {
  return (
    <div className="space-y-3">
      <div className="rounded-lg border border-slate/30 px-3 py-2.5">
        <p className="text-xs text-slate mb-0.5">Shopify store found</p>
        <p className="text-sm font-medium text-ink break-all">{domain}</p>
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
