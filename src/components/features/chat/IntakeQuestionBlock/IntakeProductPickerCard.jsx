"use client";

import { useState, useMemo, useEffect, useRef, useCallback, forwardRef } from "react";
import { ShoppingBagIcon, ExclamationTriangleIcon, PlusIcon, MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import useSWR, { mutate as swrMutate } from "swr";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { PRODUCT_TYPE_OPTIONS, normalizeProductType } from "@/constants/productTypes";
import IntakeFooter from "./IntakeFooter";

/** Light URL normalization + validation — same shape used by the previous
 *  IntakeDestinationCard so downstream consumers see identical strings. */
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
function saveProductUrl(productId, url) {
  fetch("/api/shopify/products", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, product_url: url }),
  })
    .then(() => swrMutate("shopify-products"))
    .catch(() => {});
}
function saveProductType(productId, type, onDone) {
  fetch("/api/shopify/products", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ productId, product_type: type || null }),
  })
    .then(() => swrMutate("shopify-products"))
    .catch(() => {})
    .finally(() => onDone?.());
}

/**
 * Merged product picker + ad destination URL.
 * Pick one product, then fill in the ad link in the same step.
 *
 * URL input appears alongside the selected product. Pre-populated from
 * `product.productUrl` when present; on Continue the value is saved back to
 * the products row so future intakes / re-edits start with it filled.
 *
 * Emits both `product_pick` and `product_details` shapes via onSelect so the
 * downstream plan generator (which reads `product_details.products[0].url`)
 * keeps working unchanged.
 */
export default function IntakeProductPickerCard({
  onSelect,
  onChatAbout,
  disabled,
  onPrev,
  mentionedProductId,
  mentionedMultiple = false,
  selectedProductId,
  previousUrl,
  // Path A asks the user for product_type INSIDE the picker (gates v5
  // eligibility before they spend more time). Path C collects type on the
  // dedicated product_pricing card, so the strategist wrapper passes
  // showTypeField={false} to avoid asking twice + racing two save paths
  // (PATCH /api/shopify/products vs intake-submit UPDATE products).
  showTypeField = true,
  // Same rationale for product_url: Path A collects it here, Path C asks
  // for it on the product_pricing card. When false, hides the URL input,
  // skips URL validation in continueDisabled, and skips the Path A save.
  showUrlField = true,
}) {
  const { data: products } = useSWR("shopify-products", fetchShopifyProducts, { refreshInterval: 3000 });
  const { openPanel } = useWorkspace();
  const [selectedId, setSelectedId] = useState(selectedProductId || mentionedProductId || null);
  const [search, setSearch] = useState("");
  const [url, setUrl] = useState(previousUrl || "");
  const [urlInitializedFor, setUrlInitializedFor] = useState(null);
  const [productType, setProductType] = useState("");
  // True while a local PATCH is in flight. Suppresses the prop-sync effect so a
  // poll that returns stale data mid-save can't briefly overwrite the user's
  // just-picked value. Once the save lands and we revalidate, the effect runs
  // again and reconciles with server truth.
  const savingTypeRef = useRef(false);
  const lastSelectedIdRef = useRef(null);
  const listRef = useRef(null);
  const selectedRowRef = useRef(null);
  const didScrollToSelectedRef = useRef(false);

  // Sync selection when returning to this step with an existing answer
  useEffect(() => {
    if (selectedProductId) setSelectedId(selectedProductId);
  }, [selectedProductId]);

  const productList = useMemo(() => {
    if (!products?.length) return [];
    return products
      .map((p) => ({
        id: p.shopify_product_id || p.id,
        dbId: p.dbId || p.id,
        name: p.title || p.product_name || "Product",
        priceCents: p.price_cents || null,
        marginPercent: p.margin_percent || null,
        imageUrl: p.images?.[0]?.url || null,
        productUrl: p.product_url || null,
        // Defensive: legacy products imported from Shopify carry the platform's
        // free-text productType (e.g. "Snowboards") in this column. Treat
        // anything not in our enum as null so the picker shows "Select your
        // type" and Continue stays disabled until the user picks explicitly.
        productType: normalizeProductType(p.product_type),
      }))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  }, [products]);

  const filteredList = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return productList;
    return productList.filter((p) => p.name.toLowerCase().includes(q));
  }, [productList, search]);

  // Match by id or dbId since @mentions store dbId while the list uses shopify_product_id
  const selected = productList.find((p) => p.id === selectedId || p.dbId === selectedId);

  // Pre-populate URL when the user selects a product. Priority:
  //   1. previousUrl (re-entering step from confirm) — already in `url` state
  //   2. product.productUrl (saved on the products row)
  //   3. empty (new product, never visited)
  // We track which product the URL was initialized for so switching products
  // re-seeds. We don't clobber a user's typed URL on selection re-render.
  useEffect(() => {
    if (!selected) return;
    if (urlInitializedFor === selected.id) return;
    const seed = previousUrl || selected.productUrl || "";
    setUrl(seed);
    setUrlInitializedFor(selected.id);
  }, [selected, previousUrl, urlInitializedFor]);

  // Sync product_type from the selected row whenever it changes externally
  // (Assets panel save → SWR revalidation → new selected.productType reaches
  // here). Always re-seeds on product switch. Skipped while a local save is
  // in flight so the user's just-picked value isn't clobbered by a poll that
  // races ahead of the PATCH.
  useEffect(() => {
    if (!selected) return;
    const productSwitched = lastSelectedIdRef.current !== selected.id;
    lastSelectedIdRef.current = selected.id;
    if (savingTypeRef.current && !productSwitched) return;
    const next = selected.productType || "";
    setProductType((prev) => (prev === next ? prev : next));
  }, [selected]);

  const handleTypeChange = useCallback((newType) => {
    setProductType(newType);
    if (!selected?.id) return;
    savingTypeRef.current = true;
    saveProductType(selected.id, newType, () => {
      savingTypeRef.current = false;
    });
  }, [selected?.id]);

  // On step land, scroll the pre-selected row into view inside the scroll
  // container so users immediately see what's chosen — without scrolling the
  // outer chat. Only fires once per mount, not on every selection change.
  useEffect(() => {
    if (didScrollToSelectedRef.current) return;
    if (!selected) return;
    const container = listRef.current;
    const row = selectedRowRef.current;
    if (!container || !row) return;
    const rowTop = row.offsetTop - container.offsetTop;
    const rowCenter = rowTop - container.clientHeight / 2 + row.clientHeight / 2;
    container.scrollTo({ top: Math.max(0, rowCenter), behavior: "auto" });
    didScrollToSelectedRef.current = true;
  }, [selected]);

  const urlValid = isValidUrl(url);
  const continueDisabled = !selected
    || (showUrlField && !urlValid)
    || (showTypeField && !productType);

  const handleConfirm = () => {
    if (continueDisabled) return;
    const trimmed = normalizeUrl(url);
    // Save back to the products row so this URL is the default next time.
    // Skipped when the field is hidden (Path C handles URL persistence on
    // the product_pricing card to avoid two save paths racing).
    if (showUrlField && selected.id && trimmed && trimmed !== selected.productUrl) {
      saveProductUrl(selected.id, trimmed);
    }
    onSelect?.({
      ...selected,
      product_type: productType,
      url: trimmed,
      // product_details shape — bundled here so IntakeQuestionBlock can fan
      // out into both answers.product_pick and answers.product_details.
      productDetails: {
        label: trimmed,
        products: [{
          id: selected.id,
          dbId: selected.dbId || null,
          name: selected.name,
          url: trimmed,
        }],
      },
    });
  };

  if (!products) {
    return <div className="py-4 text-center text-[13px] text-slate/50">Loading products...</div>;
  }

  if (!productList.length) {
    return (
      <div className="flex flex-col items-center gap-3 py-6 text-center">
        <ShoppingBagIcon className="w-10 h-10 text-slate/30" />
        <p className="text-[13px] text-slate/60">No products found. Connect Shopify or add manually.</p>
        <button
          type="button"
          onClick={() => openPanel("products")}
          className="flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-plum hover:bg-plum/10 rounded-lg transition-colors"
        >
          <PlusIcon className="w-4 h-4" />
          Add products
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-[13px] font-medium text-ink">Choose one</p>
        <div className="relative">
          <MagnifyingGlassIcon className="w-3.5 h-3.5 text-slate/40 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search"
            className="pl-7 pr-2 py-1 text-[12px] text-ink placeholder:text-slate/40 bg-slate/5 border border-slate/15 rounded-md focus:outline-none focus:border-ink/30 focus:bg-paper transition-colors w-40"
          />
        </div>
      </div>

      {mentionedMultiple && (
        <div className="flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-50 border border-amber-200/60">
          <ExclamationTriangleIcon className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
          <p className="text-[12px] text-amber-800">
            We recommend 1 product per campaign. Multiple products dilute targeting and make it harder for Meta to optimize. Pick the one you want to test first.
          </p>
        </div>
      )}

      <div ref={listRef} className="space-y-1.5 max-h-[320px] overflow-y-auto">
        {filteredList.length === 0 ? (
          <p className="py-3 text-center text-[12px] text-slate/50">No products match "{search}"</p>
        ) : (
          filteredList.map((product) => {
            const isSelected = product.id === selectedId || product.dbId === selectedId;
            return (
              <ProductRow
                key={product.id}
                ref={isSelected ? selectedRowRef : null}
                product={product}
                isSelected={isSelected}
                onSelect={() => setSelectedId(product.id)}
                url={isSelected ? url : ""}
                onUrlChange={isSelected && showUrlField ? setUrl : undefined}
                productType={isSelected && showTypeField ? productType : ""}
                onTypeChange={isSelected && showTypeField ? handleTypeChange : undefined}
                disabled={disabled}
              />
            );
          })
        )}
      </div>

      <IntakeFooter
        onBack={onPrev}
        onChatAbout={onChatAbout}
        onContinue={handleConfirm}
        continueLabel="Continue"
        continueDisabled={continueDisabled}
        disabled={disabled}
      />
    </div>
  );
}

const ProductRow = forwardRef(function ProductRow({ product, isSelected, onSelect, url, onUrlChange, productType, onTypeChange, disabled }, ref) {
  const { name, imageUrl } = product;

  // Stop click propagation on inputs/selects so interacting with them doesn't
  // toggle the row.
  const stop = (e) => e.stopPropagation();

  return (
    <div
      ref={ref}
      role="button"
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(); }
      }}
      className={`w-full flex flex-col gap-2 px-3 py-2.5 rounded-lg border text-left transition-colors cursor-pointer
        ${isSelected
          ? "border-ink bg-coal/5"
          : "border-slate/15 hover:border-slate/30 hover:bg-slate/3"
        }`}
    >
      <div className="flex items-center gap-3">
        {imageUrl ? (
          <img src={imageUrl} alt={name} className="w-10 h-10 rounded-md object-cover shrink-0 border border-slate/10" />
        ) : (
          <div className="w-10 h-10 rounded-md bg-slate/10 flex items-center justify-center shrink-0">
            <ShoppingBagIcon className="w-5 h-5 text-slate/30" />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-medium text-ink truncate">{name}</p>
        </div>
        {isSelected && (
          <div className="w-5 h-5 rounded-full bg-coal flex items-center justify-center shrink-0">
            <svg className="w-3 h-3 text-cream" fill="none" viewBox="0 0 24 24" strokeWidth={3} stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
            </svg>
          </div>
        )}
      </div>

      {isSelected && onUrlChange && (
        <input
          type="url"
          value={url}
          onChange={(e) => onUrlChange(e.target.value)}
          onClick={stop}
          onKeyDown={stop}
          placeholder="Paste product link"
          disabled={disabled}
          className="w-full text-[13px] text-ink bg-paper border border-slate/20 rounded-md px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-plum/30 placeholder:text-slate/30"
        />
      )}

      {isSelected && onTypeChange && (
        <select
          value={productType || ""}
          onChange={(e) => onTypeChange(e.target.value)}
          onClick={stop}
          onKeyDown={stop}
          disabled={disabled}
          className="w-full text-[13px] text-ink bg-paper border border-slate/20 rounded-md px-2.5 py-1.5 outline-none focus:ring-1 focus:ring-plum/30"
        >
          <option value="" disabled>Select your type</option>
          {PRODUCT_TYPE_OPTIONS.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      )}
    </div>
  );
});

async function fetchShopifyProducts() {
  const res = await fetch("/api/shopify/products");
  if (!res.ok) return [];
  const data = await res.json();
  return data.products || [];
}
