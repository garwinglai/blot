"use client";

import { useState } from "react";
import usePlatformDetection from "@/hooks/onboarding/usePlatformDetection";
import { readShopDomain } from "@/lib/integrations/shopifyDomain";
import ShopifyStoreFound from "./ShopifyStoreFound";

/**
 * Connect a Shopify store: one box, one button, whatever they type.
 *
 * ⚠️ ONE BOX, BECAUSE TWO PRODUCED TWO ERRORS AT ONCE. A website box used to hand
 * off to a separate .myshopify.com box when it failed, and the second box would
 * refuse an ordinary domain while the first box's complaint was still sitting
 * above it — two red paragraphs about two different addresses in one modal.
 * Nobody holds that distinction in their head. The box takes anything and the
 * flow works out whether it can connect it or has to go looking.
 *
 * ⚠️ SUBMITTING CLEARS THE LAST ANSWER. An error survived into the next attempt
 * before, so a fixed address still had the old failure printed above it.
 *
 * ⚠️ NOTHING OPENS A WINDOW UNTIL THERE IS SOMEWHERE TO SEND IT. A popup opened
 * after a lookup is refused by the browser, because the click's activation has
 * expired. Connecting is a second click on a store already on screen, which is
 * both unblockable and honest about what happens next.
 */
export default function ShopifyConnectFlow({ defaultUrl, onContinue, onClose }) {
  const [url, setUrl] = useState(defaultUrl || "");
  const [problem, setProblem] = useState(null);
  const [found, setFound] = useState(null);
  const detection = usePlatformDetection();

  const submit = async () => {
    // Every attempt starts clean. Nothing from the last one gets to stand.
    setProblem(null);
    detection.reset();

    const read = readShopDomain(url);
    if (read.error) { setProblem(read.error); return; }

    // Already the address OAuth needs. No lookup can improve on that.
    if (read.domain) { setFound({ domain: read.domain, host: read.domain }); return; }

    const result = await detection.detect(`https://${read.website}`);
    if (result.shopDomain) {
      // Connect the myshopify domain, show them the one they typed.
      setFound({ domain: result.shopDomain, host: read.website });
      return;
    }
    setProblem(explain(read.website, result));
  };

  const startOver = () => {
    setFound(null);
    setProblem(null);
    detection.reset();
  };

  if (found) {
    return (
      <ShopifyStoreFound
        host={found.host}
        onConnect={() => onContinue({ shopUrl: found.domain })}
        onBack={startOver}
      />
    );
  }

  return (
    <div className="space-y-3">
      <label className="block text-sm font-medium text-ink">Store URL</label>
      <input
        type="text"
        value={url}
        onChange={(e) => { setUrl(e.target.value); setProblem(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && url.trim() && !detection.detecting) submit(); }}
        placeholder="yourbrand.com"
        className="w-full px-3 py-2 text-sm border border-slate/30 rounded-lg bg-paper text-ink placeholder:text-slate focus:outline-none focus:border-plum/50 focus:ring-1 focus:ring-plum/20"
        disabled={detection.detecting}
      />
      {problem && <p className="text-sm text-apricot">{problem}</p>}
      <button
        onClick={submit}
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

/**
 * Why the lookup came back empty, and what to do next.
 *
 * ⚠️ IT ONLY CLAIMS WHAT WE ACTUALLY LEARNED. "Not a Shopify store" is a
 * statement about the site, and we are entitled to it only when we read the page,
 * asked DNS, and found no Shopify in either. A refused fetch tells us nothing,
 * and saying otherwise once told the owner of a real store it did not exist.
 *
 * ⚠️ EVERY ANSWER ENDS AT THE SAME BOX. It is still on screen, so the instruction
 * is to type something else into it, never to go and find another form.
 */
function explain(site, result) {
  if (result.platform === "shopify") {
    return `${site} is a Shopify store, but we couldn't work out its .myshopify.com address. Enter that address here instead.`;
  }
  if (result.error) {
    return `We couldn't read ${site} from here, which is normal for a store that blocks automated visits. If it's built on Shopify, enter its .myshopify.com address here instead.`;
  }
  return `${site} is not a Shopify store. Blot connects stores that are built on Shopify.`;
}
