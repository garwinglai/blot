import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook for Shopify web analytics (sessions, page views, traffic sources)
 * Uses ShopifyQL — returns { unavailable: true } on Starter plan
 */
export function useShopifyAnalytics() {
  const { data, error, isLoading, mutate } = useSWR(
    "/api/shopify/analytics",
    fetcher,
    { revalidateOnFocus: false, dedupingInterval: 60000 }
  );

  return {
    traffic: data?.traffic || null,
    sources: data?.sources || null,
    unavailable: data?.unavailable || false,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
