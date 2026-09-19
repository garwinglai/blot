import useSWR from "swr";

const fetcher = (url) => fetch(url).then((r) => r.json());

/**
 * Advertisable Facebook Pages for one ad account, plus which Page that account
 * is connected to (connectedPageId/Name) and the account's own name. Powers the
 * campaign Identity row + picker. Cached and focus-stable — the list rarely
 * changes within a session.
 *
 * `adAccountId` is the account the campaign will launch from (the plan's pin).
 * ⚠️ IT IS PART OF THE CACHE KEY, and has to be: Pages are listed per ad
 * account, so without it in the key two campaigns on two accounts would share
 * one cached list and the second would show the first's Pages.
 *
 * `pageId` asks for the Instagram account linked to THAT Page (the plan's pinned
 * one), so a settings page can name the account its ads post as rather than
 * describing it. Omit either and the owner's default account, and that account's
 * connected Page, answer instead.
 */
export function metaPagesKey({ pageId = null, adAccountId = null } = {}) {
  const query = new URLSearchParams();
  if (adAccountId) query.set("adAccountId", adAccountId);
  if (pageId) query.set("pageId", pageId);
  const qs = query.toString();
  return `/api/meta/pages${qs ? `?${qs}` : ""}`;
}

export function useMetaPages({ pageId = null, adAccountId = null } = {}) {
  const { data, error, isLoading } = useSWR(metaPagesKey({ pageId, adAccountId }), fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 60_000,
  });
  return {
    pages: data?.pages || [],
    connectedPageId: data?.connectedPageId || null,
    connectedPageName: data?.connectedPageName || null,
    // How the requested Page appears ON an ad — { id, name, picture_url } — so
    // the preview can draw the advertiser Meta will draw.
    profile: data?.profile || null,
    instagram: data?.instagram || null,
    // The account these Pages belong to, as the server resolved it — which is
    // the pinned one, or the default when the pin no longer connects.
    adAccountId: data?.adAccountId || null,
    adAccountName: data?.adAccountName || null,
    adAccountCurrency: data?.adAccountCurrency || null,
    isLoading,
    error: data?.error || error || null,
  };
}
