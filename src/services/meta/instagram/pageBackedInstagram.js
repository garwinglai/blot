/**
 * Page-Backed Instagram Account (PBIA) resolution.
 *
 * When an advertiser has a Facebook Page but no Instagram account, Meta lets a
 * "ghost" IG identity be derived from the Page so ads can still run on Instagram
 * placements. The ad shows the Page's name + photo as the IG profile (the name
 * renders as non-clickable black text, and the PBIA can't post organically).
 * @see https://developers.facebook.com/docs/graph-api/reference/page/page_backed_instagram_accounts/
 *
 * Fetch-or-create: we GET first and only POST when none exists, so we never
 * create duplicates regardless of POST idempotency. Needs the PAGE access token
 * (not the user/system token) — reading/creating a PBIA is a Page-scoped action.
 */

import { createMetaClient } from "@/services/integrations/meta";

/**
 * Return the Page's existing PBIA id, creating one if the Page has none.
 *
 * @param {Object} params
 * @param {string} params.pageAccessToken  the Page access token (metadata.page_access_token)
 * @param {string} params.pageId           the Facebook Page id
 * @returns {Promise<{ id: string|null, created: boolean }>} id is null if it couldn't be resolved
 */
export async function fetchOrCreatePageBackedInstagramAccount({ pageAccessToken, pageId }) {
  if (!pageAccessToken || !pageId) return { id: null, created: false };
  const client = createMetaClient(pageAccessToken);

  // 1. Existing PBIA?
  try {
    const res = await client.request(`/${pageId}/page_backed_instagram_accounts`, {
      params: { fields: "id" },
    });
    const existing = res?.data?.[0]?.id;
    if (existing) return { id: String(existing), created: false };
  } catch (e) {
    console.warn("[PBIA] lookup failed:", e.message);
    // Fall through to create — a lookup failure shouldn't block the attempt.
  }

  // 2. None — create one.
  try {
    const res = await client.request(`/${pageId}/page_backed_instagram_accounts`, {
      method: "POST",
    });
    return { id: res?.id ? String(res.id) : null, created: !!res?.id };
  } catch (e) {
    console.warn("[PBIA] create failed:", e.message);
    return { id: null, created: false };
  }
}
