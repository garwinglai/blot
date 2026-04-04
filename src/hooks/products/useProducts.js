"use client";

import useSWR from "swr";

const fetchProducts = async () => {
  const response = await fetch("/api/shopify/products");
  if (!response.ok) throw new Error("Failed to fetch products");
  const data = await response.json();
  return data.products || [];
};

/**
 * SWR hook for user's imported products (with linked asset images).
 * Shape: [{ id, dbId, title, images: [{ id, url, name }], ... }]
 */
export function useProducts() {
  const { data: products = [], error, isLoading, mutate } = useSWR(
    "shopify-products",
    fetchProducts,
    { revalidateOnFocus: false, dedupingInterval: 60000 }
  );

  return { products, error, isLoading, refetch: mutate };
}
