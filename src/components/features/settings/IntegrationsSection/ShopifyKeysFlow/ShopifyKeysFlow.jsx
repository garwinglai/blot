"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui";
import { readShopDomain } from "@/lib/integrations/shopifyDomain";
import usePlatformDetection from "@/hooks/onboarding/usePlatformDetection";
import Walkthrough from "./Walkthrough";
import KeyFields from "./KeyFields";
import ScopeChip from "./ScopeChip";

/**
 * Connect a Shopify store with keys the merchant made themselves.
 *
 * Two columns so the boxes stay visible next to the step that says which key
 * goes where. The steps scroll on their own.
 *
 * One scroll area on mobile, two on desktop. Below `md` the columns stack and
 * the body scrolls as one, since nested scroll boxes on a phone trap the user.
 * That is what the `md:` prefixes on the overflow rules do.
 *
 * The browser only checks that all three boxes are full. Whether a key works is
 * something only Shopify can answer, so the server asks it.
 */
export default function ShopifyKeysFlow({ defaultShopUrl, onConnected, onClose }) {
  /**
   * The store address is prefilled from `brandKit.business.source_url`. It is
   * usually a storefront domain, which `resolveShop` looks up on submit. Stays
   * editable for merchants with several stores.
   */
  const [values, setValues] = useState({
    shop: defaultShopUrl || "",
    clientId: "",
    clientSecret: "",
  });
  const [problem, setProblem] = useState(null);
  const [fieldError, setFieldError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [missing, setMissing] = useState(null);
  const detection = usePlatformDetection();

  /**
   * Is there more of the step list below the fold, right now?
   *
   * Measured, so the fade only appears when something is actually hidden. On
   * most laptops the list fits and a permanent gradient would be decoration.
   */
  const stepsRef = useRef(null);
  const [more, setMore] = useState(false);
  useEffect(() => {
    const el = stepsRef.current;
    if (!el) return;
    const check = () => setMore(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
    check();
    el.addEventListener("scroll", check, { passive: true });
    // Fonts landing and the window resizing both change the answer.
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => {
      el.removeEventListener("scroll", check);
      ro.disconnect();
    };
  }, []);

  const ready = values.shop.trim() && values.clientId.trim() && values.clientSecret.trim();

  const change = (key, value) => {
    setValues((v) => ({ ...v, [key]: value }));
    // Last attempt's complaint does not get to stand over a changed answer.
    setProblem(null);
    setFieldError(null);
  };

  /**
   * Turn whatever they typed into the .myshopify.com address the API needs.
   *
   * The Admin API is only served on the store's myshopify subdomain. A custom
   * domain is looked up via platform detection against the public storefront.
   *
   * Returns the domain, or null after setting an error that says what to do.
   */
  const resolveShop = async () => {
    const read = readShopDomain(values.shop);
    if (read.error) {
      setProblem(read.error);
      setFieldError("shop");
      return null;
    }
    if (read.domain) return read.domain;

    const found = await detection.detect(`https://${read.website}`);
    if (found.shopDomain) return found.shopDomain;

    /**
     * Never says "not a Shopify store". A store that blocks automated visits
     * looks identical to one that does not exist, so the message points to where
     * they already saw the myshopify address.
     */
    setProblem(
      `We could not read ${read.website} from here. Enter your .myshopify.com address instead. You saw it in step 4, when you picked your store.`,
    );
    setFieldError("shop");
    return null;
  };

  const submit = async () => {
    if (!ready || submitting) return;
    setSubmitting(true);
    setProblem(null);
    setFieldError(null);

    try {
      const shop = await resolveShop();
      if (!shop) return;

      const res = await fetch("/api/integrations/shopify/connect-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, shop }),
      });
      const data = await res.json().catch(() => ({}));

      if (!res.ok || !data.connected) {
        setProblem(data.error || "That did not work. Check the three boxes.");
        setFieldError(data.field || null);
        return;
      }

      /**
       * A connection missing a scope still connects, but imports partial data
       * (products with no orders, say). Say which scope is missing instead of
       * closing on "connected".
       */
      if (data.missingScopes?.length) {
        setMissing(data.missingScopes);
        return;
      }
      onConnected?.(data);
    } catch {
      setProblem("We could not reach Blot just now. Try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (missing) return <MissingScopes scopes={missing} onDone={() => onConnected?.({ connected: true })} />;

  /**
   * ⚠️ `grid-rows-[minmax(0,1fr)]` is load-bearing. A grid's implicit row is
   * `auto` and sizes to its content, so on a short window the row outgrows the
   * capped card and the overflow is clipped with no way to scroll to it. Pinning
   * the row to the container height is what lets the column scroll.
   */
  return (
    <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden md:grid md:grid-cols-[1.1fr_1fr] md:grid-rows-[minmax(0,1fr)] md:gap-8">
      {/* Steps. Scrolls alone on desktop so the boxes opposite stay put. */}
      <div className="relative md:min-h-0 md:flex md:flex-col">
        <div ref={stepsRef} className="md:min-h-0 md:overflow-y-auto md:pr-1">
          {/*
            "Store owner" is a real gate. Collaborator accounts have no Dev
            Dashboard access, so an agency or VA cannot do this for the owner.
          */}
          <p className="text-sm text-ink/60 mb-5 leading-relaxed">
            Shopify needs you to make a key. Takes about five minutes, once. You
            need to be the store owner.
          </p>
          <Walkthrough />
        </div>
        {/*
          A clean cut looks like the end of the list, and somebody who stops at
          step 4 never installs the app and never gets a key. Only rendered while
          something really is hidden below — see `more` above.
        */}
        {more && (
          <div className="hidden md:block pointer-events-none absolute bottom-0 left-0 right-1 h-6 bg-gradient-to-t from-raised to-transparent" />
        )}
      </div>

      {/* Boxes. Always visible on desktop, whatever the steps are doing. */}
      <div className="mt-6 pt-6 border-t border-silver md:mt-0 md:pt-0 md:border-t-0 md:border-l md:border-silver md:pl-8 md:pr-1 md:min-h-0 md:overflow-y-auto md:flex md:flex-col">
        {/*
          ⚠️ Centred with `my-auto`, not `justify-center`. On a scrollable flex
          column `justify-center` clips the top of content taller than the box,
          and that part cannot be scrolled back to. `my-auto` degrades to normal
          scrolling.
        */}
        <div className="md:my-auto">
          <p className="text-[15px] font-semibold text-ink mb-4">Paste your keys</p>

          <KeyFields values={values} onChange={change} fieldError={fieldError} disabled={submitting} />

          {problem && <p className="mt-3 text-sm text-apricot">{problem}</p>}

          <Button
            variant="primary"
            className="w-full mt-5"
            onClick={submit}
            disabled={!ready || submitting}
          >
            {/* Two different waits, so they get two different words. */}
            {detection.detecting
              ? "Finding your store..."
              : submitting
                ? "Checking with Shopify..."
                : "Connect store"}
          </Button>
          <button
            type="button"
            onClick={onClose}
            className="w-full px-4 py-2 mt-1 text-slate hover:text-ink text-sm"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}

/** Connected, but one permission short. Says which, and how to add it. */
function MissingScopes({ scopes, onDone }) {
  return (
    <div className="space-y-4 max-w-md">
      <p className="text-sm text-ink">Your store is connected.</p>
      <p className="text-sm text-slate">
        One permission is missing, so part of your data will not come through:
      </p>
      <div className="flex flex-wrap gap-1.5">
        {scopes.map((s) => (
          <ScopeChip key={s} value={s} />
        ))}
      </div>
      <p className="text-sm text-slate">
        To fix it: open your app in Shopify. Add it in the Versions tab. Click Release.
      </p>
      <Button variant="primary" className="w-full" onClick={onDone}>
        Got it
      </Button>
    </div>
  );
}
