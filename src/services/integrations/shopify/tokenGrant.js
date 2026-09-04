/**
 * Shopify client-credentials grant — the connect path that needs no App Store
 * listing, no distribution method, and no Shopify billing.
 *
 * ── Why this exists at all ────────────────────────────────────────────────────
 *
 * The OAuth path in `oauth.js` cannot work for a real merchant until the Partner
 * app picks a distribution method, and the only method serving many stores is
 * Public — which means App Store review, App Bridge embedding, and (requirement
 * 1.2) billing App-Store-originated merchants through Shopify instead of Stripe.
 * Weeks of work and a permanent second billing path, bought to read products and
 * orders.
 *
 * ⚠️ A DEV STORE INSTALLS WITHOUT A DISTRIBUTION METHOD AND A REAL STORE DOES
 * NOT. That asymmetry is why OAuth looked fine in testing and failed for the
 * first real customer. Never "verify" the OAuth path on a dev store again.
 *
 * This grant sidesteps all of it: the MERCHANT creates an app in their own Dev
 * Dashboard and hands us its client ID and secret. We mint short-lived tokens
 * from those, indefinitely, with no further merchant involvement.
 *
 * ── The one hard constraint ───────────────────────────────────────────────────
 *
 * ⚠️ THE APP AND THE STORE MUST BE IN THE SAME SHOPIFY ORGANIZATION. That is the
 * whole reason the merchant creates the app themselves and we cannot create it
 * for them. An app we own, pointed at their store, returns `shop_not_permitted` —
 * and so does a dev store created outside the Dev Dashboard. Shopify's error text
 * is useless to a store owner, so `describeTokenError` translates it.
 *
 * ── Token lifetime ────────────────────────────────────────────────────────────
 *
 * ⚠️ THE KEYS ARE PERMANENT; THE TOKENS ARE NOT. `expires_in` is always 86399
 * (24h). The merchant never redoes anything — `getValidToken` mints a fresh token
 * whenever the stored one nears expiry. Do NOT surface the 24-hour window in the
 * UI: it reads as "this breaks daily", which is the opposite of true.
 */

const TOKEN_TIMEOUT_MS = 10000;

/**
 * What Blot actually reads. One definition, so the walkthrough's copy buttons,
 * the connect route's warning, and the stored row can never drift apart.
 *
 * ⚠️ LIVES HERE RATHER THAN IN THE ROUTE. An App Router route file may only
 * export its handlers and a few known config keys, so a stray export there is
 * either dropped or refused depending on the Next version.
 */
export const REQUIRED_SCOPES = ["read_products", "read_orders"];

/** Raised when Shopify refuses the keys. `.reason` selects the UI copy. */
export class ShopifyGrantError extends Error {
  constructor(reason, message) {
    super(message);
    this.name = "ShopifyGrantError";
    this.code = "shopify_grant_refused";
    this.reason = reason;
  }
}

/**
 * Exchange a client ID + secret for a 24-hour Admin API access token.
 *
 * ⚠️ FORM-ENCODED, NOT JSON. The authorization-code exchange next door posts
 * JSON to this same URL and works. This grant is documented as
 * application/x-www-form-urlencoded. They are not interchangeable.
 *
 * @returns {{ accessToken: string, scope: string, expiresIn: number }}
 */
export async function mintShopifyToken({ shop, clientId, clientSecret }) {
  if (!shop || !clientId || !clientSecret) {
    throw new ShopifyGrantError("missing", "Store address, client ID and client secret are all required.");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TOKEN_TIMEOUT_MS);

  let res;
  let body;
  try {
    res = await fetch(`https://${shop}/admin/oauth/access_token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: clientId,
        client_secret: clientSecret,
      }),
      signal: controller.signal,
    });
    body = await res.json().catch(() => ({}));
  } catch (err) {
    // An aborted fetch and a DNS failure both land here. Neither one means the
    // merchant's keys are wrong, so never tell them that.
    throw new ShopifyGrantError(
      "unreachable",
      err?.name === "AbortError" ? "Shopify did not respond in time." : `Could not reach ${shop}.`,
    );
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok || !body?.access_token) {
    throw new ShopifyGrantError(
      classify(res.status, body),
      body?.error_description || body?.error || `Shopify refused the keys (${res.status}).`,
    );
  }

  return {
    accessToken: body.access_token,
    scope: body.scope || "",
    // Shopify sends 86399. Trust the response, but never let a missing or absurd
    // value produce a token we would then treat as valid forever.
    expiresIn: Number.isFinite(body.expires_in) && body.expires_in > 0 ? body.expires_in : 86399,
  };
}

/** Map Shopify's refusal onto a reason the UI can explain. */
function classify(status, body) {
  const raw = `${body?.error || ""} ${body?.error_description || ""}`.toLowerCase();
  if (raw.includes("shop_not_permitted")) return "wrong_org";
  if (status === 401 || status === 403 || raw.includes("invalid_client")) return "bad_keys";
  if (status === 404) return "no_such_shop";
  return "refused";
}

/**
 * Plain-language explanation of a failed exchange, for the connect modal.
 *
 * ⚠️ EVERY ANSWER NAMES THE NEXT ACTION. "invalid_client" is Shopify's wording
 * and tells a store owner nothing about which of the three boxes to fix.
 */
export function describeTokenError(reason) {
  switch (reason) {
    case "wrong_org":
      return "That app belongs to a different Shopify account. Build the app from the account that owns this store.";
    case "bad_keys":
      return "Shopify did not accept those keys. Copy both again, with no extra spaces.";
    case "no_such_shop":
      return "We could not find that store. Check the store address.";
    case "unreachable":
      return "We could not reach Shopify just now. Try again in a moment.";
    default:
      return "Shopify refused the connection. Check the store address and both keys.";
  }
}

/**
 * Mint a token and persist it on the integration row. This is the shopify
 * refresh strategy used by `getValidToken`.
 *
 * ⚠️ THE SECRET LIVES IN `refresh_token` AND THE ID IN `metadata`, DELIBERATELY.
 * `refresh_token` already means "the long-lived credential we exchange for
 * short-lived ones" — Canva uses it for exactly that — so this needs no schema
 * change and adds no new secret-bearing column to audit. The client ID is not a
 * secret and sits in metadata beside the shop domain.
 */
export async function refreshShopifyToken(supabase, integration) {
  const clientId = integration?.metadata?.client_id;
  const clientSecret = integration?.refresh_token;
  const shop = integration?.metadata?.shop_domain;

  if (!clientId || !clientSecret || !shop) {
    // An OAuth-era row carries no keys. It should never reach here — its
    // token_expires_at is null, so getValidToken treats it as permanent — but
    // failing loudly beats minting nothing and looking like a network blip.
    throw new ShopifyGrantError("missing", "This connection has no stored keys.");
  }

  const { accessToken, scope, expiresIn } = await mintShopifyToken({ shop, clientId, clientSecret });

  await supabase
    .from("user_integrations")
    .update({
      access_token: accessToken,
      token_expires_at: new Date(Date.now() + expiresIn * 1000).toISOString(),
      ...(scope ? { scopes: scope.split(",").map((s) => s.trim()).filter(Boolean) } : {}),
    })
    .eq("id", integration.id);

  return accessToken;
}
