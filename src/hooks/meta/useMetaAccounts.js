import useSWR from "swr";

const KEY = "/api/integrations/meta/accounts";
const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * One fresh read of the accounts, outside SWR. Null when it cannot be read.
 *
 * ⚠️ For a caller that DECIDES on the result. SWR's `mutate()` resolves to whatever
 * the cache holds when its own request is discarded for a newer one, and right after
 * a connect the cache has just been cleared, so it resolved to nothing and the
 * default-account dialog was skipped. Seed the cache with this result afterwards.
 */
export async function readMetaAccounts() {
  try {
    const res = await fetch(KEY);
    return res.ok ? await res.json() : null;
  } catch {
    return null;
  }
}

/**
 * Hook to fetch connected Meta ad accounts for the current user
 * Returns all Meta integrations (one per connected ad account), the default first,
 * so a caller that falls back to `accounts[0]` lands on the owner's default.
 */
export function useMetaAccounts() {
  const { data, error, isLoading, mutate } = useSWR(
    KEY,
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
