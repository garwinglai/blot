"use client";

import { useState, useCallback } from "react";
import { mutate } from "swr";

export default function useShopifyImport({ saveToProducts = true, checkTable = "assets" } = {}) {
  const [status, setStatus] = useState("idle"); // idle|loading|selecting|importing|done|error
  const [products, setProducts] = useState([]);
  const [importResult, setImportResult] = useState(null);
  const [error, setError] = useState(null);
  const [needsConnect, setNeedsConnect] = useState(false); // false | "connect" | "reconnect"
  const [shop, setShop] = useState(null); // known store domain, for reconnect

  const fetchProducts = useCallback(async () => {
    setStatus("loading");
    setError(null);
    setNeedsConnect(false);
    try {
      const res = await fetch(`/api/shopify/products?refresh=true&all=true&check=${checkTable}`);
      if (!res.ok) {
        let data = {};
        try { data = await res.json(); } catch { /* non-JSON */ }
        // Shopify tokens never expire — "reconnect" only happens on revoke/uninstall,
        // and the store is known so we can reconnect inline. "connect" (never linked)
        // has no known store, so it routes the user to Settings.
        const connectState = data.error === "needs_reconnect" ? "reconnect"
          : (data.error === "not_connected" || res.status === 404) ? "connect"
            : false;
        setNeedsConnect(connectState);
        if (data.shop) setShop(data.shop);
        setError(
          connectState === "reconnect" ? "Your Shopify connection needs to be reconnected."
            : connectState === "connect" ? "Connect Shopify to import your products."
              : "Failed to load products."
        );
        setStatus("error");
        return;
      }
      const data = await res.json();
      setProducts(data.products || []);
      setStatus("selecting");
    } catch {
      setError("Network error. Please try again.");
      setStatus("error");
    }
  }, [checkTable]);

  const importImages = useCallback(async (selectedIds) => {
    setStatus("importing");
    setError(null);
    try {
      // Send full product data for the selected products
      const selectedProducts = products.filter((p) => selectedIds.includes(p.id));
      const res = await fetch("/api/shopify/import-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ products: selectedProducts, saveToProducts }),
      });
      if (!res.ok) {
        setError("Import failed. Please try again.");
        setStatus("error");
        return;
      }
      const data = await res.json();
      setImportResult(data);
      setStatus("done");
      mutate("assets");
      if (saveToProducts) mutate("shopify-products");
    } catch {
      setError("Network error during import.");
      setStatus("error");
    }
  }, [products, saveToProducts]);

  const reset = useCallback(() => {
    setStatus("idle");
    setProducts([]);
    setImportResult(null);
    setError(null);
    setNeedsConnect(false);
  }, []);

  return { status, products, importResult, error, needsConnect, shop, fetchProducts, importImages, reset };
}
