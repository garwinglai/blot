import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for Shopify store overview (revenue, orders, AOV)
 */
export function useShopifyOverview() {
  const { data, error, isLoading, mutate } = useSWR(
    "/api/shopify/overview",
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60000 }
  );

  return {
    revenue: data?.revenue ?? null,
    orderCount: data?.orderCount ?? null,
    aov: data?.aov ?? null,
    currency: data?.currency || "USD",
    recentOrders: data?.recentOrders || [],
    unavailable: data?.unavailable || false,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
