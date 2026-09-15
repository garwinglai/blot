import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Hook to fetch connected Meta ad accounts for the current user
 * Returns all Meta integrations (one per connected ad account), the default first,
 * so a caller that falls back to `accounts[0]` lands on the owner's default.
 */
export function useMetaAccounts() {
  const { data, error, isLoading, mutate } = useSWR(
    "/api/integrations/meta/accounts",
    fetcher,
    {
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      dedupingInterval: 60000,
    }
  );

  return {
    accounts: data?.accounts || [],
    defaultAccountId: data?.defaultAccountId || null,
    needsDefault: !!data?.needsDefault,
    isLoading,
    error: error || data?.error,
    mutate,
  };
}
