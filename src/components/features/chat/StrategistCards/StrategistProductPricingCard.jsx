"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { CheckCircleIcon, ExclamationTriangleIcon, ArrowPathIcon } from "@heroicons/react/24/outline";
import { PRODUCT_TYPE_OPTIONS, V5_ELIGIBLE_PRODUCT_TYPES, normalizeProductType } from "@/constants/productTypes";

/** Light URL normalization + validation — same shape Path A's intake card
 *  uses (so saved values are interchangeable across paths). */
function normalizeUrl(raw) {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}
function isValidUrl(raw) {
  const normalized = normalizeUrl(raw);
  try {
    const u = new URL(normalized);
    return u.hostname.includes(".");
  } catch {
    return false;
  }
}

/**
 * Strategist card for "this product's economics."
 *
 * Five fields, all per-product (none touch account-level business_economics):
 *
 *   - Product page URL     — landing page Meta will send traffic to.
 *                            Required.
 *   - Product price        — list price for one unit.
 *   - Average order value  — what the basket actually totals when this
 *                            product converts (captures bundle / cross-sell —
 *                            e.g. $37 pee-pad listed, $77 average basket).
 *                            Optional; defaults to price when blank.
 *   - Profit margin        — gross margin %.
 *   - Product type         — physical / digital / service / subscription.
 *                            Gates v5 SALES path eligibility — only
 *                            physical_product + digital_product route through
 *                            the live SALES plan; service / subscription hit
 *                            a "coming soon" path at emit.
 *
 * Saves all to products.{product_url, price_cents, aov_cents, margin_percent,
 * product_type}, plus the per-plan working_draft override
 * (aov_override_cents = AOV when set; margin_override_pct).
 *
 * No "Save as default" toggle — there's no account-level destination here.
 * Conflating per-product economics with account AOV was an actual bug we
 * fixed earlier ($158 product price written into account AOV).
 */
export default function StrategistProductPricingCard({
  request,
  conversationId,
  onSendMessage,
  disabled,
  // Embedded mode — used by StrategistWizardCard. Skips chrome + own
  // Continue button + own POST. Bubbles validated payload via onChange
  // so the wizard collects across steps and submits in batch.
  embedded = false,
  onChange,
  initialValue,
}) {
  const product = request?.prefill?.product || null;
  const brandKitDefaults = request?.prefill?.brand_kit || null;
  const reason = request?.reason || null;

  const initialPrice = product?.price_cents ?? null;
  const initialAov = product?.aov_cents ?? null;
  // brand_kit margin_pct_default is no longer a meaningful prefill — margin
  // is per-product and the resolver doesn't fall back to business margin
  // anymore. Leave the field blank when the product has no margin set; the
  // user fills in their actual product margin (which may differ wildly from
  // the catalog average).
  const initialMargin = product?.margin_pct ?? null;
  const initialType = normalizeProductType(product?.product_type) || "";
  const initialUrl = product?.product_url || "";

  // AOV provenance — drives the helper text under the AOV input. Auto-computed
  // values get a "From your Shopify baskets" badge so the user knows it's
  // data-backed; user-entered values stick. The 'user_skipped' source is
  // no longer reachable — AOV is required on this card now.
  const aovSource = product?.aov_source || null;

  const [productUrl, setProductUrl] = useState(initialUrl);
  const [priceDollars, setPriceDollars] = useState(
    initialPrice != null && initialPrice > 0 ? (initialPrice / 100).toFixed(2) : ""
  );
  // AOV pre-fill — ONLY when product.aov_cents is set in the DB
  // (Shopify-auto-pop OR prior user entry). When AOV is empty, leave the
  // field blank so the user can submit blank (legitimate signal: "I don't
  // know my basket AOV") instead of unknowingly accepting price as AOV.
  // We don't write price as AOV to the DB on blank submit; resolver falls
  // back to price at read time for break-even math.
  const [aovDollars, setAovDollars] = useState(() => {
    if (initialAov != null && initialAov > 0) return (initialAov / 100).toFixed(2);
    return "";
  });
  const [margin, setMargin] = useState(
    initialMargin != null && initialMargin > 0 ? String(initialMargin) : ""
  );
  const [productType, setProductType] = useState(initialType);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitted, setSubmitted] = useState(false);

  const cleanDollar = (raw) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    return parts.length > 2
      ? parts[0] + "." + parts.slice(1).join("")
      : parts[1]?.length > 2
        ? parts[0] + "." + parts[1].slice(0, 2)
        : cleaned;
  };

  // Pad to 2 decimals on blur so money fields always render like money
  // ("50" → "50.00", "12.5" → "12.50"). Empty stays empty (AOV is optional;
  // an empty field signals "use the cascade" to the server, distinct from
  // "0.00").
  const formatMoneyOnBlur = (raw) => {
    if (raw == null || raw === "") return "";
    const num = parseFloat(raw);
    if (!Number.isFinite(num)) return "";
    return num.toFixed(2);
  };

  const handleMarginChange = (raw) => {
    const cleaned = raw.replace(/[^0-9.]/g, "");
    const parts = cleaned.split(".");
    const val = parts.length > 2 ? parts[0] + "." + parts.slice(1).join("") : cleaned;
    if (val === "") return setMargin("");
    const num = Math.min(parseFloat(val) || 0, 100);
    setMargin(String(num));
  };

  const priceCents = useMemo(() => {
    const num = parseFloat(priceDollars);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
  }, [priceDollars]);

  const aovCents = useMemo(() => {
    const num = parseFloat(aovDollars);
    return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : null;
  }, [aovDollars]);

  const marginNum = useMemo(() => {
    const num = parseFloat(margin);
    return Number.isFinite(num) && num > 0 && num <= 100 ? num : null;
  }, [margin]);

  // FOUR FIELDS REQUIRED — URL + price + margin + type. AOV is optional;
  // the user can leave it blank and the server will default aov_cents to
  // price_cents (single-unit conservative floor). The card pre-fills the
  // AOV field with price as a hint so the user can either accept it (one
  // click), edit to enter a real basket AOV, or clear it (server still
  // defaults to price). Type is required so the v5 eligibility gate has
  // a definitive answer. URL must look like a real domain — Meta needs it
  // as the ad's destination.
  const urlValid = isValidUrl(productUrl);
  const isValid = urlValid && priceCents != null && marginNum != null && !!productType;
  const typeIneligible = productType && !V5_ELIGIBLE_PRODUCT_TYPES.has(productType);

  // Embedded mode — bubble validated payload up to the wizard whenever the
  // user changes a field. Standalone mode (default) is unaffected.
  useEffect(() => {
    if (!embedded || !onChange) return;
    if (!isValid) {
      onChange(null);
      return;
    }
    const payload = {
      card_type: "product_pricing",
      product_id: product?.id || request?.product_id || null,
      product_url: normalizeUrl(productUrl),
      price_cents: priceCents,
      margin_percent: marginNum,
      product_type: productType,
    };
    if (aovCents != null) payload.aov_cents = aovCents;
    onChange(payload);
  }, [embedded, onChange, isValid, product?.id, request?.product_id, productUrl, priceCents, marginNum, productType, aovCents]);

  const handleSubmit = useCallback(async () => {
    if (!isValid || submitting || submitted) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const payload = {
        card_type: "product_pricing",
        conversation_id: conversationId,
        product_id: product?.id || request?.product_id || null,
        product_url: normalizeUrl(productUrl),
        price_cents: priceCents,
        margin_percent: marginNum,
        product_type: productType,
      };
      // Only send AOV when user provided one — null tells the API to skip
      // updating that column and the resolver to fall back to price.
      if (aovCents != null) payload.aov_cents = aovCents;
      const res = await fetch("/api/strategist/intake-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "save_failed");
      }
      const data = await res.json();
      setSubmitted(true);
      if (data?.trigger_message) onSendMessage?.(data.trigger_message);
    } catch (err) {
      console.error("[StrategistProductPricingCard] submit failed:", err);
      setSubmitError(err.message || "save_failed");
    } finally {
      setSubmitting(false);
    }
  }, [isValid, submitting, submitted, conversationId, product, request, productUrl, priceCents, aovCents, marginNum, productType, onSendMessage]);

  // Embedded mode renders just the form — no chrome, no header. The wizard
  // owns the surrounding container and provides Next/Submit.
  const outerClass = embedded
    ? "flex flex-col gap-3"
    : "mt-3 rounded-xl border border-plum/25 overflow-hidden bg-plum/5 shadow-sm";

  return (
    <div className={outerClass}>
      {!embedded && (
      <div className="px-4 py-3 border-b border-plum/15 flex items-center gap-3">
        {product?.image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={product.image_url} alt={product.name || ""} className="w-10 h-10 rounded-md object-cover bg-paper" />
        ) : (
          <div className="w-10 h-10 rounded-md bg-plum/10 border border-plum/15" />
        )}
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="text-[14px] font-semibold text-ink truncate">
            {product?.name || "Product economics"}
          </span>
          {reason && (
            <span className="text-[12px] leading-snug text-ink/60">{reason}</span>
          )}
        </div>
      </div>
      )}

      <div className={embedded ? "flex flex-col gap-3" : "px-4 py-3 flex flex-col gap-3"}>
        {/*
          Post-submit lock: pointer-events-none + opacity reduction freezes
          every descendant's mouse interaction (catches divs with custom
          onClick that don't honor `disabled`). aria-disabled signals the
          same to assistive tech. Inputs already honor disabled={...}, but
          this is belt-and-suspenders if any clickable surface gets added
          later. submitError + submitted footer stay outside this wrapper
          so the "Saved" confirmation remains visible/legible. The wrapper
          re-applies `flex flex-col gap-3` so spacing is preserved.
        */}
        <div
          className={`flex flex-col gap-3 ${submitted ? "pointer-events-none opacity-60" : ""}`}
          aria-disabled={submitted || undefined}
        >
        <div className="flex flex-col gap-1">
          <label className="text-[12px] text-slate/60">Product page URL</label>
          <input
            type="url"
            value={productUrl}
            onChange={(e) => setProductUrl(e.target.value)}
            placeholder="https://yourstore.com/products/..."
            disabled={disabled || submitting || submitted}
            className="w-full text-[13px] text-ink bg-paper border border-slate/20 rounded-lg px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-plum/30 placeholder:text-slate/30"
          />
          <span className="text-[11px] text-ink/40">
            Where Meta sends traffic for this campaign.
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label className="text-[12px] text-slate/60">Product price</label>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <span className="text-[13px] text-slate/40 pl-2.5 select-none">$</span>
              <input
                type="text"
                inputMode="decimal"
                value={priceDollars}
                onChange={(e) => setPriceDollars(cleanDollar(e.target.value))}
                onBlur={(e) => setPriceDollars(formatMoneyOnBlur(e.target.value))}
                placeholder="50.00"
                disabled={disabled || submitting || submitted}
                className="w-full text-[13px] text-ink bg-transparent px-1.5 py-1.5 outline-none tabular-nums"
              />
            </div>
            <span className="text-[11px] text-ink/40">List price per unit</span>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[12px] text-slate/60">Avg order value</label>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <span className="text-[13px] text-slate/40 pl-2.5 select-none">$</span>
              <input
                type="text"
                inputMode="decimal"
                value={aovDollars}
                onChange={(e) => setAovDollars(cleanDollar(e.target.value))}
                onBlur={(e) => setAovDollars(formatMoneyOnBlur(e.target.value))}
                placeholder={priceDollars || "0.00"}
                disabled={disabled || submitting || submitted}
                className="w-full text-[13px] text-ink bg-transparent px-1.5 py-1.5 outline-none tabular-nums"
              />
            </div>
            <span className="text-[11px] text-ink/40">
              {aovSource === "shopify_basket" && initialAov != null && initialAov > 0
                ? `From your Shopify baskets — avg basket when this product converts`
                : "Basket total when this converts"}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            <label className="text-[12px] text-slate/60">Profit margin</label>
            <div className="flex items-center border border-slate/20 rounded-lg bg-paper focus-within:ring-1 focus-within:ring-plum/30">
              <input
                type="text"
                inputMode="decimal"
                value={margin}
                onChange={(e) => handleMarginChange(e.target.value)}
                placeholder="40"
                disabled={disabled || submitting || submitted}
                className="w-full text-[13px] text-ink bg-transparent pl-2.5 pr-1.5 py-1.5 outline-none tabular-nums"
              />
              <span className="text-[13px] text-slate/40 pr-2.5 select-none">%</span>
            </div>
            <span className="text-[11px] text-ink/40">Gross margin per sale</span>
          </div>
        </div>

        <p className="text-[11px] text-ink/50 leading-snug px-1">
          AOV captures bundle / cross-sell — the average basket total when this product converts. {aovSource === "shopify_basket"
            ? <>Pre-filled from your real Shopify orders. Edit if you know better.</>
            : <>Optional — leave blank if you don&apos;t know yet. Blot will fall back to the product price as a conservative floor. Fill in when you know your real average basket.</>}
        </p>

        <div className="flex flex-col gap-1">
          <label className="text-[12px] text-slate/60">Product type</label>
          <select
            value={productType}
            onChange={(e) => setProductType(e.target.value)}
            disabled={disabled || submitting || submitted}
            className="text-[13px] text-ink bg-paper border border-slate/20 rounded-lg px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-plum/30 disabled:opacity-60"
          >
            <option value="">Pick a type</option>
            {PRODUCT_TYPE_OPTIONS.map((t) => (
              <option key={t.value} value={t.value}>{t.label}</option>
            ))}
          </select>
          <span className="text-[11px] text-ink/40">
            Gates which campaign path runs. Today only Physical and Digital launch live; Service and Subscription are coming soon.
          </span>
          {typeIneligible && (
            <div className="flex items-start gap-2 px-3 py-2 mt-1 rounded-md border border-amber-200/60 bg-amber-50/50">
              <ExclamationTriangleIcon className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
              <p className="text-[12px] text-ink/75 leading-snug">
                Service / Subscription campaigns aren&apos;t live yet — Blot can save your economics, but plan emit is blocked until the path ships. Pick Physical or Digital to proceed end-to-end.
              </p>
            </div>
          )}
        </div>

        {!embedded && (
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!isValid || disabled || submitting || submitted}
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-paper bg-plum hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed px-3.5 py-1.5 rounded-md transition-colors"
            >
              {submitting ? (<><ArrowPathIcon className="w-3.5 h-3.5 animate-spin" /> Saving…</>) : "Continue"}
            </button>
          </div>
        )}
        </div>

        {!embedded && submitError && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-red-200/60 bg-red-50/50">
            <ExclamationTriangleIcon className="w-4 h-4 text-red-600 mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/75 leading-snug">Couldn&apos;t save: {submitError}. Try again.</p>
          </div>
        )}
        {!embedded && submitted && (
          <div className="flex items-center gap-1.5">
            <CheckCircleIcon className="w-3.5 h-3.5 text-emerald-600" />
            <p className="text-[12px] text-ink/60">Saved. Continuing the plan…</p>
          </div>
        )}
      </div>
    </div>
  );
}
