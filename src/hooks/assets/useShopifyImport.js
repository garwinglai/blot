"use client";

import { useState, useCallback } from "react";
import { mutate } from "swr";

export default function useShopifyImport() {
  const [status, setStatus] = useState("idle"); // idle|loading|selecting|importing|done|error
  const [products, setProducts] = useState([]);
  const [importResult, setImportResult] = useState(null);
  const [error, setError] = useState(null);

  const fetchProducts = useCallback(async () => {
    setStatus("loading");
    setError(null);
    try {
      const res = await fetch("/api/shopify/products");
      if (!res.ok) {
        const msg = res.status === 404
          ? "Connect Shopify first in Settings"
          : "Failed to load products";
        setError(msg);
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
  }, []);

  const importImages = useCallback(async (productIds) => {
    setStatus("importing");
    setError(null);
    try {
      const res = await fetch("/api/shopify/import-images", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds }),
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
    } catch {
      setError("Network error during import.");
      setStatus("error");
    }
  }, []);

  const reset = useCallback(() => {
    setStatus("idle");
    setProducts([]);
    setImportResult(null);
    setError(null);
  }, []);

  return { status, products, importResult, error, fetchProducts, importImages, reset };
}
