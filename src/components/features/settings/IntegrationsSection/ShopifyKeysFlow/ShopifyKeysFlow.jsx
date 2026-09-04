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
 * ⚠️ TWO COLUMNS, AND THE BOXES ARE THE REASON. Stacked, the five steps pushed
 * the three inputs below the fold, so the person pasting a key could not see the
 * step that told them which key it was. Side by side, the steps scroll on their
 * own and the boxes never move.
 *
 * ⚠️ ONE SCROLL AREA ON MOBILE, TWO ON DESKTOP. Below `md` the columns stack and
 * the whole body scrolls as one, because two stacked independent scroll boxes on
 * a phone is a trap you cannot get out of. Above `md` each column scrolls itself.
 * That is what the `md:` prefixes on the overflow rules are doing.
 *
 * ⚠️ NOTHING IS VALIDATED IN THE BROWSER BEYOND "ARE THESE THREE BOXES FULL".
 * Whether a key works is a question only Shopify can answer, and a client-side
 * guess that says "that looks wrong" about a key that is fine is worse than no
 * check at all. The button submits; the server asks Shopify.
 */
export default function ShopifyKeysFlow({ defaultShopUrl, onConnected, onClose }) {
  /**
   * ⚠️ THE STORE ADDRESS IS PREFILLED FROM WHAT ONBOARDING ALREADY LEARNED.
   * `brandKit.business.source_url` is their website, captured long before this
   * modal opens, so asking them to type it again is asking for something we
   * have. It arrives as a storefront domain rather than a myshopify one, which
   * is fine: `resolveShop` looks it up on submit. Editable, never locked — a
   * merchant with several stores has to be able to correct it.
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
   * ⚠️ MEASURED, NOT ASSUMED, BECAUSE THE FADE IS EITHER A SIGNAL OR A SMUDGE.
   * The steps were rewritten to fit without scrolling on an ordinary laptop, so
   * a permanent gradient would sit over blank space on most screens — decoration
   * that means nothing, which is exactly what the design rules forbid. On a short
   * window the list DOES still scroll, and there the fade is the only thing
   * saying "keep going". So it appears only when something is actually hidden,
   * and disappears once you reach the end.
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
   * ⚠️ ONLY .myshopify.com CAN BE CALLED, AND THAT IS SHOPIFY'S RULE, NOT OURS.
   * The Admin API is served on the store's permanent myshopify subdomain and
   * nowhere else; a custom domain is the storefront. But an owner-operator knows
   * their store as nomohaus.com, and half of them have never typed the myshopify
   * address in their lives. So the box takes either and this does the lookup —
   * the same detection the old OAuth flow used, against their own public
   * storefront.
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
     * ⚠️ IT NEVER SAYS "NOT A SHOPIFY STORE". A store that blocks automated
     * visits looks identical to one that does not exist, and telling a real
     * merchant their shop is not on Shopify is both wrong and insulting. The
     * answer names where they can read the address instead — and they saw it one
     * step ago, when they picked the store to install on.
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
       * ⚠️ A HALF-PERMISSIONED CONNECTION IS REAL, SO IT IS NEVER SILENT. Ticking
       * read_products but not read_orders connects fine and then imports products
       * while every order number stays empty. Closing on a cheerful "connected"
       * would leave somebody hunting for data they were never told was missing.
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
   * ⚠️ `grid-rows-[minmax(0,1fr)]` IS LOAD-BEARING. A grid's implicit row is
   * `auto`, which sizes to its CONTENT, so on a short window the row grew to the
   * full height of the step list while the card stayed capped at 80vh. The
   * overflow was then clipped by the card, and `min-h-0` on the columns never got
   * a chance to matter because the row itself was already too tall. Measured at a
   * 373px viewport: card 298px, steps 382px, 84px permanently unreachable.
   * Pinning the row to the container height is what lets the column scroll.
   */
  return (
    <div className="flex-1 min-h-0 overflow-y-auto md:overflow-hidden md:grid md:grid-cols-[1.1fr_1fr] md:grid-rows-[minmax(0,1fr)] md:gap-8">
      {/* Steps. Scrolls alone on desktop so the boxes opposite stay put. */}
      <div className="relative md:min-h-0 md:flex md:flex-col">
        <div ref={stepsRef} className="md:min-h-0 md:overflow-y-auto md:pr-1">
          {/*
            ⚠️ "STORE OWNER" IS A REAL GATE, NOT POLITENESS. Collaborator accounts
            have no Dev Dashboard access at all, so an agency or a VA cannot do
            this on the owner's behalf — they would follow four steps and hit a
            wall. Saying so up front costs one short sentence and saves that.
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
          ⚠️ CENTRED WITH `my-auto`, NOT `justify-center`, AND THE DIFFERENCE IS
          A BUG. The steps column is much taller than this one, which left the
          boxes stranded at the top against a column of dead space. Centring
          fixes that — but `justify-center` on a scrollable flex column clips the
          TOP of any content taller than the box, and clipped-by-centring cannot
          be scrolled back to. `my-auto` centres the same way and degrades to
          normal scrolling the moment the content stops fitting.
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
