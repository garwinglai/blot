import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Advertisable Facebook Pages for the connected account, plus which one is the
 * account default (connectedPageId/Name). Powers the campaign Identity row +
 * picker. Cached and focus-stable — the list rarely changes within a session.
 *
 * `pageId` asks for the Instagram account linked to THAT Page (the plan's pinned
 * one), so a settings page can name the account its ads post as rather than
 * describing it. Omit it and the account's connected Page is used.
 */
export function useMetaPages(pageId = null) {
  const key = pageId ? `/api/meta/pages?pageId=${encodeURIComponent(pageId)}` : "/api/meta/pages";
  const { data, error, isLoading } = useSWR(key, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
  });
  return {
    pages: data?.pages || [],
    connectedPageId: data?.connectedPageId || null,
    connectedPageName: data?.connectedPageName || null,
    instagram: data?.instagram || null,
    isLoading,
    error: data?.error || error || null,
  };
}
