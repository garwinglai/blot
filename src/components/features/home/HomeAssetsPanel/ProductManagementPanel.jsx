"use client";

import { useState, useMemo, useCallback, useEffect, useRef, lazy, Suspense } from "react";
import { PlusIcon, MagnifyingGlassIcon, ShoppingBagIcon, CheckIcon, TrashIcon, ArrowDownTrayIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import useSWR, { mutate } from "swr";
import { Modal, Button, SkeletonRows, LoadingSpinner } from "@/components/ui";
import { useIntegrations } from "@/hooks";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import ProductRow, { PRODUCT_COLS } from "./ProductRow";
import { describeScrapeOutcome } from "./scrapeOutcome";

const SKIP_CONFIRM_KEY = "blot-products-delete-skip-confirm";

const ProductImagePicker = lazy(() => import("./ProductImagePicker"));
const ShopifyImportModal = lazy(() => import("./ShopifyImportModal/ShopifyImportModal"));
const ProductModal = lazy(() => import("./ProductModal/ProductModal"));

// Columns must align with PRODUCT_COLS in ProductRow.
const SORT_COLUMNS = [
  { key: "name", label: "Product", align: "left" },
  { key: "price", label: "Price", align: "right" },
  { key: "aov", label: "AOV", align: "right" },
  { key: "margin", label: "Margin", align: "right" },
  { key: "type", label: "Type", align: "center" },
];

async function fetchProducts() {
  const res = await fetch("/api/shopify/products");
  if (!res.ok) return [];
  const data = await res.json();
  return data.products || [];
}

export default function ProductManagementPanel() {
  const { data: products, isLoading } = useSWR("shopify-products", fetchProducts);
  const { integrations } = useIntegrations();
  const { openPanel, panelData, openTick, activePanel } = useWorkspace();
  const shopifyConnected = integrations.some((i) => i.platform === "shopify");

  // Prefill search from panelData.searchQuery so callers like the strategist
  // setup card can open this panel scoped to a specific product. Keyed off
  // openTick (incremented on every openPanel call) so re-clicking the same
  // row reliably re-applies the filter — object identity on panelData alone
  // doesn't change when the caller passes a stable row reference.
  const [search, setSearch] = useState(panelData?.searchQuery || "");
  useEffect(() => {
    if (activePanel !== "products") return;
    if (panelData?.searchQuery) setSearch(panelData.searchQuery);
  }, [openTick, activePanel, panelData]);
  const [sortBy, setSortBy] = useState("name");
  const [sortDir, setSortDir] = useState("asc");
  const [pickerProductId, setPickerProductId] = useState(null);
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [shopifyImportOpen, setShopifyImportOpen] = useState(false);
  const [addProductOpen, setAddProductOpen] = useState(false);
  // The row that was clicked open. Same modal as Add, seeded with a product.
  const [detailProduct, setDetailProduct] = useState(null);
  // Multi-select for bulk delete. Holds product ids (id || shopify_product_id).
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [showBulkDelete, setShowBulkDelete] = useState(false);
  const [dontAskAgain, setDontAskAgain] = useState(false);
  const addMenuRef = useRef(null);

  // "saving…" while any row-level or panel-level PATCH/POST/DELETE is in
  // flight; flips to "saved" once the in-flight counter drains, then idles.
  const [saveStatus, setSaveStatus] = useState("idle");
  const pendingSavesRef = useRef(0);
  const savedTimerRef = useRef(null);
  const trackSave = useCallback(async (fn) => {
    pendingSavesRef.current += 1;
    clearTimeout(savedTimerRef.current);
    setSaveStatus("saving");
    try {
      return await fn();
    } finally {
      pendingSavesRef.current = Math.max(0, pendingSavesRef.current - 1);
      if (pendingSavesRef.current === 0) {
        setSaveStatus("saved");
        savedTimerRef.current = setTimeout(() => setSaveStatus("idle"), 1500);
        /**
         * ⚠️ ANNOUNCED HERE BECAUSE THIS IS THE ONE PLACE EVERY PRODUCT WRITE
         * PASSES THROUGH — row autosave, the modal, bulk delete, image changes.
         * The welcome tutorial's product-details step is finished by evidence in
         * the database rather than by a click, so before this it could only find
         * out on a 4-second poll: the owner typed a margin and watched an unticked
         * row do nothing for several seconds. Announcing the drain (not each
         * individual save) means one revalidation after a burst of edits.
         *
         * ⚠️ AND IT STAYS A NOTIFICATION, NOT A CALL. This panel knows nothing
         * about the tutorial and must not — it is a plain products editor that any
         * account opens. Whoever cares listens; see TutorialContext.
         */
        window.dispatchEvent(new CustomEvent("blot:products-saved"));
      }
    }
  }, []);
  useEffect(() => () => clearTimeout(savedTimerRef.current), []);

  const allProducts = useMemo(() => {
    return (products || []).map((p) => ({ ...p, margin_percent: p.margin_percent ?? 0 }));
  }, [products]);

  const sorted = useMemo(() => {
    let list = allProducts;
    if (search) {
      const q = search.toLowerCase();
      list = list.filter((p) => (p.title || p.product_name || "").toLowerCase().includes(q));
    }
    // sortBy === null means "unsorted" — keep the API order (newest first),
    // which surfaces a just-added product at the top.
    if (!sortBy) return list;
    return [...list].sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;
      if (sortBy === "name") return dir * (a.title || a.product_name || "").localeCompare(b.title || b.product_name || "");
      if (sortBy === "price") return dir * ((a.price_cents || 0) - (b.price_cents || 0));
      // AOV is bundle-aware; falls back to price when null so empty rows
      // sort alongside the price they'd cascade to.
      if (sortBy === "aov") return dir * ((a.aov_cents ?? a.price_cents ?? 0) - (b.aov_cents ?? b.price_cents ?? 0));
      if (sortBy === "margin") return dir * ((a.margin_percent || 0) - (b.margin_percent || 0));
      // Type sort: empty values sort to the bottom regardless of direction so
      // unset products don't intermix with the categorized list.
      if (sortBy === "type") {
        const at = a.product_type || "";
        const bt = b.product_type || "";
        if (!at && bt) return 1;
        if (at && !bt) return -1;
        return dir * at.localeCompare(bt);
      }
      return 0;
    });
  }, [allProducts, search, sortBy, sortDir]);

  const handleSort = useCallback((key) => {
    if (sortBy === key) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortBy(key); setSortDir("asc"); }
  }, [sortBy]);

  // Close add menu on click outside
  useEffect(() => {
    if (!showAddMenu) return;
    const handler = (e) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target)) setShowAddMenu(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [showAddMenu]);

  const handleAddManual = useCallback(() => {
    setShowAddMenu(false);
    setAddProductOpen(true);
  }, []);

  // After the modal saves, refresh the list and drop any active sort/search so
  // the table falls back to API order (newest first) — the just-added product
  // lands at the top where the user can see it.
  const handleProductCreated = useCallback(() => {
    mutate("shopify-products");
    setSearch("");
    setSortBy(null);
  }, []);

  const handleAddShopify = useCallback(() => {
    setShowAddMenu(false);
    if (shopifyConnected) {
      setShopifyImportOpen(true);
    } else {
      openPanel("integrations");
    }
  }, [shopifyConnected, openPanel]);

  /**
   * ⚠️ THIS REPLACED THE SHOPIFY OPTION FOR EVERYONE WHO IS NOT ALREADY CONNECTED —
   * 2026-09-09, alongside Shopify moving to "coming soon" in Settings. Offering a
   * connect flow that is not ready is worse than offering nothing; reading the owner's
   * own site is the thing that actually works today, for every business type.
   *
   * `allow_existing` is what lets it run over a catalogue that already has rows. The
   * route refuses by default because the tutorial must never write guessed products
   * beside real Shopify ones, but a deliberate click here is not that case. The route
   * dedupes by title, so a second click adds nothing rather than doubling the list.
   */
  const [scraping, setScraping] = useState(false);
  // { tone, title, detail } from describeScrapeOutcome — five cases, see that module.
  const [scrapeResult, setScrapeResult] = useState(null);
  const handleScrapeSite = useCallback(async () => {
    setShowAddMenu(false);
    setScrapeResult(null);
    setScraping(true);
    try {
      const res = await fetch("/api/tutorial/scrape-products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ allow_existing: true }),
      });
      const data = await res.json().catch(() => ({}));
      // Rows only exist to refetch when something was actually written.
      if (res.ok && Number(data?.count) > 0) mutate("shopify-products");
      setScrapeResult(describeScrapeOutcome(res, data));
    } catch {
      setScrapeResult({ tone: "error", title: "Couldn't read your site", detail: "Something went wrong on our end. Try again in a moment." });
    } finally {
      setScraping(false);
    }
  }, []);

  const toggleSelect = useCallback((pid) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(pid)) next.delete(pid);
      else next.add(pid);
      return next;
    });
  }, []);

  const doBulkDelete = useCallback(async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    mutate("shopify-products", (prev) =>
      (prev || []).filter((p) => !selectedIds.has(p.id || p.shopify_product_id)),
      false
    );
    setSelectedIds(new Set());
    setShowBulkDelete(false);
    setDontAskAgain(false);
    await trackSave(async () => {
      await Promise.all(
        ids.map((productId) =>
          fetch("/api/shopify/products", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ productId }),
          })
        )
      );
      mutate("shopify-products");
    });
  }, [selectedIds, trackSave]);

  const requestBulkDelete = useCallback(() => {
    if (selectedIds.size === 0) return;
    try { if (localStorage.getItem(SKIP_CONFIRM_KEY) === "true") { doBulkDelete(); return; } } catch (_) {}
    setShowBulkDelete(true);
  }, [selectedIds, doBulkDelete]);

  const handleRemoveImage = useCallback(async (productId, img) => {
    mutate("shopify-products", (prev) =>
      (prev || []).map((p) => {
        const pid = p.id || p.shopify_product_id;
        if (pid !== productId) return p;
        return { ...p, images: (p.images || []).filter((a) => a.id !== img.id) };
      }), false
    );
    await trackSave(async () => {
      if (img.id) {
        await fetch("/api/shopify/products", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId, unlink_asset_ids: [img.id] }),
        });
      }
      mutate("shopify-products");
    });
  }, [trackSave]);

  // ⚠️ A PICK REPLACES, IT DOES NOT ADD. A product carries one image — the one
  // every generator reads — so choosing a new one unlinks whatever was there.
  // Legacy rows holding several converge to one the first time this runs.
  const handleImageSelected = useCallback(async (assets) => {
    const asset = assets[0];
    if (!pickerProductId || !asset) { setPickerProductId(null); return; }
    const row = allProducts.find((p) => (p.id || p.shopify_product_id) === pickerProductId);
    const stale = (row?.images || []).map((a) => a.id).filter((id) => id !== asset.id);
    setPickerProductId(null);
    await trackSave(async () => {
      await fetch("/api/shopify/products", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: pickerProductId,
          link_asset_ids: [asset.id],
          ...(stale.length ? { unlink_asset_ids: stale } : {}),
        }),
      });
      mutate("shopify-products");
    });
  }, [pickerProductId, allProducts, trackSave]);

  const visibleIds = sorted.map((p) => p.id || p.shopify_product_id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.has(id));
  const someSelected = visibleIds.some((id) => selectedIds.has(id));
  const toggleSelectAll = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (visibleIds.length > 0 && visibleIds.every((id) => prev.has(id))) {
        visibleIds.forEach((id) => next.delete(id));
      } else {
        visibleIds.forEach((id) => next.add(id));
      }
      return next;
    });
  };

  return (
    <div className="flex flex-col h-full overflow-hidden relative">
      {/* Search + Sort + Add */}
      <div className="shrink-0 px-3 py-2 space-y-2 border-b border-slate/8">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <MagnifyingGlassIcon className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate/40" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search products..."
              className="w-full pl-7 pr-2 py-1.5 text-[12px] bg-slate/5 border border-slate/12 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors"
            />
          </div>
          <div className="relative shrink-0" ref={addMenuRef}>
            <button
              type="button"
              onClick={() => setShowAddMenu((v) => !v)}
              className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-coal hover:bg-coal/85 rounded-lg shadow-sm transition-colors"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              Add
            </button>
            {showAddMenu && (
              <div className="absolute right-0 top-full mt-1 z-50 min-w-[150px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1">
                <button
                  type="button"
                  onClick={handleAddManual}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-ink hover:bg-slate/5 transition-colors"
                >
                  <PlusIcon className="w-4 h-4 text-slate" />
                  <span>Manual</span>
                </button>
                {/*
                  ⚠️ SHOPIFY SHOWS ONLY TO A STORE THAT IS ALREADY CONNECTED. The option
                  used to send everyone else to the integrations panel to set it up, and
                  that connection moved to "coming soon" on 2026-09-09 — so for every
                  other owner this row was a door onto a wall.
                */}
                {shopifyConnected && (
                  <button
                    type="button"
                    onClick={handleAddShopify}
                    className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-ink hover:bg-slate/5 transition-colors"
                  >
                    <img src="/integrations/greyscale/shopify_greyscale.png" alt="Shopify" className="w-4 h-4 opacity-70" />
                    <span>Shopify</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleScrapeSite}
                  disabled={scraping}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-ink hover:bg-slate/5 transition-colors disabled:opacity-50"
                >
                  {/*
                    The label stays put. The menu closes on click, so a "loading..."
                    label here would be a loading state nobody can see — the overlay
                    below the toolbar is what actually tells the owner it is running.
                  */}
                  <ArrowDownTrayIcon className="w-4 h-4 text-slate" />
                  <span>From my website</span>
                </button>
              </div>
            )}
          </div>
          {selectedIds.size > 0 && (
            <button
              type="button"
              onClick={requestBulkDelete}
              className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-cream bg-apricot hover:bg-apricot/90 rounded-lg shadow-sm transition-colors"
              aria-label={`Delete ${selectedIds.size} selected`}
            >
              <TrashIcon className="w-3.5 h-3.5" />
              {selectedIds.size}
            </button>
          )}
        </div>
      </div>

      {/*
        The scrape's answer, in the panel rather than a toast. Every outcome is
        something the owner may need to act on — no site on file, nothing found, or
        nothing new — and a message that disappears is a message they have to guess at.
      */}
      {scrapeResult && !scraping && (
        <div className="shrink-0 px-3 pt-2.5 pb-0.5">
          <div
            role="status"
            className={`flex items-start gap-2.5 rounded-lg border px-3 py-2.5 ${
              scrapeResult.tone === "ok"
                ? "border-slate/15 bg-slate/[0.03]"
                : scrapeResult.tone === "warn"
                  ? "border-slate/20 bg-slate/[0.05]"
                  : "border-apricot/30 bg-apricot/[0.06]"
            }`}
          >
            {scrapeResult.tone === "ok"
              ? <CheckIcon className="w-4 h-4 text-ink/70 shrink-0 mt-0.5" />
              : <ExclamationTriangleIcon className={`w-4 h-4 shrink-0 mt-0.5 ${scrapeResult.tone === "error" ? "text-apricot" : "text-slate"}`} />}
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink">{scrapeResult.title}</p>
              <p className="text-[11px] text-slate leading-relaxed mt-0.5">{scrapeResult.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => setScrapeResult(null)}
              className="ml-auto shrink-0 text-[11px] text-slate/60 hover:text-ink transition-colors"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/*
        ⚠️ THE LOADING STATE HAS TO BE ON THE PAGE, and the first version put it in the
        Add menu — which closes the instant you click. So the owner pressed a button,
        the menu vanished, and nothing moved for the thirty to sixty seconds a crawl
        takes. Every one of them would have clicked again.

        It covers the WHOLE panel, toolbar included, which is deliberate: while a crawl is
        running there is nothing useful to do here, and leaving the Add button live is an
        invitation to start a second one. Absolute `inset-0` against the `relative` root.
      */}
      {scraping && (
        <div
          role="status"
          aria-live="polite"
          className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-paper/85 backdrop-blur-[2px] px-6 text-center"
        >
          <LoadingSpinner size="md" />
          <div>
            <p className="text-sm font-medium text-ink">Reading your website</p>
            <p className="text-xs text-slate mt-1 max-w-[260px] leading-relaxed">
              Looking for up to ten products. This can take a minute — you can keep working
              in another panel.
            </p>
          </div>
        </div>
      )}

      {/* Product Table. @container/prow drives BOTH the column header (below)
          and every ProductRow's card↔table reflow off the same width, so they
          always flip together — no band where the header is a table but the rows
          are still cards (which a per-row container hit under the scrollbar). */}
      <div className="@container/prow flex-1 overflow-y-auto overflow-x-auto">
        {/* Sticky header — column labels double as sort controls. Hidden on a
            narrow panel where rows render as stacked cards with inline labels. */}
        <div className={`hidden @min-[600px]:grid ${PRODUCT_COLS} gap-x-1.5 items-center min-w-[476px] sticky top-0 z-10 bg-paper px-3 py-2 border-b border-slate/15 text-[11px] font-semibold uppercase tracking-wider text-slate`}>
          <div className="flex items-center justify-center">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => { if (el) el.indeterminate = someSelected && !allSelected; }}
              onChange={toggleSelectAll}
              className="w-3.5 h-3.5 rounded border-slate/40 accent-plum cursor-pointer"
              aria-label="Select all products"
            />
          </div>
          {SORT_COLUMNS.map((col) => (
            <button
              key={col.key}
              type="button"
              onClick={() => handleSort(col.key)}
              className={`${col.align === "right" ? "text-right" : col.align === "center" ? "text-center" : "text-left"} px-1.5 hover:text-ink transition-colors ${sortBy === col.key ? "text-plum" : ""}`}
            >
              {col.label}
              {sortBy === col.key && (sortDir === "asc" ? " ↑" : " ↓")}
            </button>
          ))}
        </div>

        {/* ⚠️ THE SEARCH BOX AND THE ADD BUTTON USED TO VANISH HERE. An early
            return on isLoading replaced the whole panel with "Loading
            products...", so the toolbar and the column header appeared a beat
            after the panel did and pushed the list down as they landed. Only
            the rows are unknown, so only the rows stand in. */}
        {isLoading ? (
          <SkeletonRows rows={7} label="Loading products" className="px-3 pt-1" />
        ) : sorted.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-12 px-4">
            <ShoppingBagIcon className="w-10 h-10 text-slate/20" />
            <p className="text-[13px] text-slate text-center">
              {search ? "No products match your search" : "Add what you sell — products, services, or packages."}
            </p>
            {!search && (
              <p className="text-[11px] text-slate/40 text-center max-w-[240px]">
                For the price, use what one typical transaction costs — not an hourly rate or lifetime estimate.
              </p>
            )}
          </div>
        ) : (
          sorted.map((p) => {
            const pid = p.id || p.shopify_product_id;
            return (
              <ProductRow
                key={pid}
                product={p}
                images={p.images || []}
                onChangeImage={() => setPickerProductId(pid)}
                selected={selectedIds.has(pid)}
                onToggleSelect={() => toggleSelect(pid)}
                onRemoveImage={(img) => handleRemoveImage(pid, img)}
                onOpenDetails={() => setDetailProduct(p)}
                trackSave={trackSave}
              />
            );
          })
        )}
      </div>

      {/* Image Picker Modal — single-pick: a product holds one image. */}
      {pickerProductId && (
        <Suspense fallback={null}>
          <ProductImagePicker
            single
            onSelect={handleImageSelected}
            onClose={() => setPickerProductId(null)}
          />
        </Suspense>
      )}

      {/* Shopify Import Modal */}
      {shopifyImportOpen && (
        <Suspense fallback={null}>
          <ShopifyImportModal isOpen={shopifyImportOpen} onClose={() => setShopifyImportOpen(false)} saveToProducts checkTable="products" />
        </Suspense>
      )}

      {/* Product Modal — one component for both. No `product` means "add". */}
      {addProductOpen && (
        <Suspense fallback={null}>
          <ProductModal
            isOpen
            onClose={() => setAddProductOpen(false)}
            onSaved={handleProductCreated}
            trackSave={trackSave}
          />
        </Suspense>
      )}

      {/* ...and with one, the detail view a row click opens. Keyed so opening a
          second row re-seeds the form instead of reusing the first row's state. */}
      {detailProduct && (
        <Suspense fallback={null}>
          <ProductModal
            key={detailProduct.dbId || detailProduct.id}
            isOpen
            product={detailProduct}
            onClose={() => setDetailProduct(null)}
            onSaved={() => mutate("shopify-products")}
            trackSave={trackSave}
          />
        </Suspense>
      )}

      {/* Bulk delete confirm */}
      <Modal
        isOpen={showBulkDelete}
        onClose={() => { setShowBulkDelete(false); setDontAskAgain(false); }}
        title={`Delete ${selectedIds.size} product${selectedIds.size === 1 ? "" : "s"}?`}
        showCloseButton
        darkBackdrop
        maxWidth="max-w-sm"
      >
        <p className="text-slate mb-4">This cannot be undone.</p>
        <label className="flex items-center gap-2 mb-6 text-sm text-ink">
          <input
            type="checkbox"
            checked={dontAskAgain}
            onChange={(e) => setDontAskAgain(e.target.checked)}
            className="rounded border-slate/40 accent-plum"
          />
          <span>Don&apos;t ask again</span>
        </label>
        <div className="flex gap-3 justify-end">
          <Button variant="ghost" onClick={() => { setShowBulkDelete(false); setDontAskAgain(false); }}>Cancel</Button>
          <Button variant="danger" onClick={() => {
            try { if (dontAskAgain) localStorage.setItem(SKIP_CONFIRM_KEY, "true"); } catch (_) {}
            doBulkDelete();
          }}>Delete</Button>
        </div>
      </Modal>

      {/* Save status — slides up from the footer while saving, lingers briefly on "Saved". */}
      <div
        aria-live="polite"
        className={`absolute bottom-0 left-0 right-0 px-3 py-1.5 bg-paper/95 backdrop-blur border-t border-slate/10 transition-transform duration-200 ease-out pointer-events-none ${saveStatus === "idle" ? "translate-y-full" : "translate-y-0"}`}
      >
        <p className="text-[11px] text-slate flex items-center justify-end gap-1.5">
          {saveStatus === "saving" ? (
            <>
              <span className="inline-block w-1.5 h-1.5 rounded-full bg-plum animate-pulse" />
              Saving…
            </>
          ) : (
            <>
              <CheckIcon className="w-3 h-3 text-sage-deep" />
              Saved
            </>
          )}
        </p>
      </div>
    </div>
  );
}
