import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Advertisable Facebook Pages for the connected account, plus which one is the
 * account default (connectedPageId/Name). Powers the campaign Identity row +
 * picker. Cached and focus-stable — the list rarely changes within a session.
 */
export function useMetaPages() {
  const { data, error, isLoading } = useSWR("/api/meta/pages", fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
  });
  return {
    pages: data?.pages || [],
    connectedPageId: data?.connectedPageId || null,
    connectedPageName: data?.connectedPageName || null,
    // { [pageId]: boolean } — can that Page serve WhatsApp placements. Absent
    // while loading, so callers must treat "unknown" as "don't claim either way".
    whatsappByPageId: data?.whatsappByPageId || null,
    isLoading,
    error: data?.error || error || null,
  };
}
