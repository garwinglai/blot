/**
 * getValidToken — single gateway for just-in-time (JIT) token retrieval.
 *
 * Every code path that calls a connected platform's API should get its token
 * here, never read `access_token` off the row directly. This guarantees:
 *   - a preemptive refresh (before the token is technically dead),
 *   - rotated refresh tokens are persisted (handled inside each refresh fn),
 *   - a lapsed connection is flagged (metadata.needs_reconnection) and returned
 *     as a typed error the caller can turn into a reconnect prompt.
 *
 * Meta is intentionally NOT handled here — it is multi-account (one row per ad
 * account) and uses never-expire system-user tokens. Use getMetaIntegration.
 */

import { refreshCanvaToken } from "./canva/refreshToken";
import { refreshShopifyToken } from "./shopify/tokenGrant";

// Refresh this far before the real expiry so a token can't lapse mid-request.
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

// Per-platform strategy. `refresh` must persist rotated tokens and return the
// new access token. `permanent: true` means the token never expires, so refresh
// is skipped entirely.
//
// ⚠️ SHOPIFY IS NO LONGER `permanent`, AND BOTH KINDS OF SHOPIFY ROW STILL WORK.
// It used to be, because the OAuth authorization-code grant returns an offline
// token that never expires. The client-credentials grant (tokenGrant.js) returns
// a 24-hour one instead, so the flag had to go — but nothing needed to be
// special-cased, because the two row shapes already distinguish themselves:
//
//   OAuth row               token_expires_at IS NULL  -> isExpiring() is false
//                                                     -> used as-is, never refreshed
//   client-credentials row  token_expires_at set      -> refreshed near expiry
//
// So `permanent: false` is the honest setting and `isExpiring(null) === false`
// is what keeps the old rows working. Do not "fix" that null check.
const STRATEGIES = {
  canva: { columns: "refresh_token", permanent: false, refresh: refreshCanvaToken },
  shopify: { columns: "refresh_token", permanent: false, refresh: refreshShopifyToken },
};

/**
 * Platforms this gateway knows how to keep alive.
 *
 * ⚠️ EXPORTED SO THE GENERIC `getIntegration` HELPER CAN ASK BEFORE DELEGATING.
 * That helper serves every platform including Meta, and calling getValidToken
 * for Meta throws by design. Checking membership is how it routes only the
 * platforms with a refresh strategy through here.
 */
export const REFRESHABLE_PLATFORMS = Object.keys(STRATEGIES);

/**
 * @param {object} supabase - authed Supabase client
 * @param {string} userId
 * @param {"canva"|"shopify"} platform
 * @returns {Promise<{ token: string|null, integration: object|null, error: string|null, status: number }>}
 *   error is null on success, else "not_connected" | "needs_reconnect" | "fetch_failed".
 */
export async function getValidToken(supabase, userId, platform) {
  const strategy = STRATEGIES[platform];
  if (!strategy) throw new Error(`getValidToken: unsupported platform "${platform}"`);

  const select = ["id", "access_token", "token_expires_at", "metadata", strategy.columns]
    .filter(Boolean)
    .join(", ");

  const { data: integration, error: fetchErr } = await supabase
    .from("user_integrations")
    .select(select)
    .eq("user_id", userId)
    .eq("platform", platform)
    .eq("is_active", true)
    .maybeSingle();

  if (fetchErr) {
    console.error(`[getValidToken:${platform}] fetch error:`, fetchErr.message);
    return { token: null, integration: null, error: "fetch_failed", status: 500 };
  }
  if (!integration?.access_token) {
    return { token: null, integration: null, error: "not_connected", status: 400 };
  }

  // Permanent or still-valid token — use as-is (clears any stale reconnect flag).
  if (strategy.permanent || !isExpiring(integration.token_expires_at)) {
    return success(supabase, integration, integration.access_token);
  }

  // Token is expiring (or expired) — refresh preemptively.
  try {
    const token = await strategy.refresh(supabase, integration);
    integration.access_token = token;
    return success(supabase, integration, token);
  } catch (err) {
    // A concurrent request may have already refreshed — Canva rotates single-use
    // refresh tokens, so parallel refreshes race. Re-read before giving up.
    const fresh = await reload(supabase, select, userId, platform);
    if (fresh?.access_token && !isExpiring(fresh.token_expires_at)) {
      return success(supabase, fresh, fresh.access_token);
    }
    console.warn(`[getValidToken:${platform}] refresh failed:`, err.message);
    await markIntegrationNeedsReconnect(supabase, integration);
    return { token: null, integration, error: "needs_reconnect", status: 401 };
  }
}

/** True when the token is missing an expiry or within the refresh buffer. */
function isExpiring(tokenExpiresAt) {
  if (!tokenExpiresAt) return false;
  return new Date(tokenExpiresAt).getTime() - Date.now() <= REFRESH_BUFFER_MS;
}

async function reload(supabase, select, userId, platform) {
  const { data } = await supabase
    .from("user_integrations")
    .select(select)
    .eq("user_id", userId)
    .eq("platform", platform)
    .eq("is_active", true)
    .maybeSingle();
  return data;
}

/** Return a valid token, clearing any stale needs_reconnection flag first. */
async function success(supabase, integration, token) {
  await clearNeedsReconnect(supabase, integration);
  integration.access_token = token;
  return { token, integration, error: null, status: 200 };
}

/**
 * Flag the row so Settings shows "Connection expired" (same signal Meta uses).
 * Exported so call sites that detect a revoked token at API-call time (e.g.
 * Shopify's permanent token returning 401) can raise the same signal — this
 * helper can't detect that from a token timestamp.
 */
export async function markIntegrationNeedsReconnect(supabase, integration) {
  await supabase
    .from("user_integrations")
    .update({ metadata: { ...(integration.metadata || {}), needs_reconnection: true } })
    .eq("id", integration.id);
}

/** Clear a stale needs_reconnection flag once a valid token is confirmed. */
async function clearNeedsReconnect(supabase, integration) {
  if (!integration.metadata?.needs_reconnection) return;
  const next = { ...integration.metadata };
  delete next.needs_reconnection;
  await supabase.from("user_integrations").update({ metadata: next }).eq("id", integration.id);
  integration.metadata = next;
}
