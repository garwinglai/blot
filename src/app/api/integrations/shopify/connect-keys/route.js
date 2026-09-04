/**
 * POST /api/integrations/shopify/connect-keys
 *
 * Connect a Shopify store with a client ID + secret the merchant generated in
 * their own Dev Dashboard, instead of the OAuth round trip.
 *
 * ⚠️ THIS EXISTS BECAUSE OAUTH CANNOT REACH A REAL MERCHANT TODAY. The Partner
 * app has no distribution method, and the only one that serves many stores is
 * Public — App Store review, App Bridge, and billing App-Store-originated
 * merchants through Shopify rather than Stripe. See tokenGrant.js for the whole
 * argument. This route is the half-day path to the same product and order data.
 *
 * ⚠️ THE AUTHED CLIENT WRITES HERE, NOT THE SERVICE KEY. user_integrations has
 * own-row RLS policies for insert/update/delete, and this request has a session,
 * so RLS is free enforcement. The OAuth callback reaches for createAdminClient
 * only because the code exchange happens with no session attached; copying that
 * choice into a route that has one would discard a real safety net.
 *
 * ⚠️ VALIDATE BY ACTUALLY CALLING SHOPIFY, NEVER BY INSPECTING THE STRINGS. A
 * client ID that looks well-formed and a client ID that works are different
 * facts, and only one of them matters to somebody staring at a Connect button.
 * We mint a token and read the shop before writing a row, so a stored connection
 * is always one that has already worked at least once.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  validateShopDomain,
  mintShopifyToken,
  createShopifyClient,
  describeTokenError,
  REQUIRED_SCOPES,
} from "@/services/integrations/shopify";

export const runtime = "nodejs";

export async function POST(request) {
  const { user, error: authError, supabase } = await getAuthUser();
  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Send JSON." }, { status: 400 });
  }

  // Trim every field. A copied key routinely arrives with a trailing newline,
  // and "your keys are wrong" is an infuriating answer to an invisible space.
  const clientId = String(payload?.clientId || "").trim();
  const clientSecret = String(payload?.clientSecret || "").trim();
  const shop = validateShopDomain(String(payload?.shop || "").trim());

  if (!shop) {
    return NextResponse.json(
      { error: "That store address does not look right. It ends in .myshopify.com.", field: "shop" },
      { status: 400 },
    );
  }
  if (!clientId || !clientSecret) {
    return NextResponse.json(
      { error: "Paste both keys.", field: clientId ? "clientSecret" : "clientId" },
      { status: 400 },
    );
  }

  // 1. Do the keys work? This is the only question that matters first, and
  //    Shopify is the only thing that can answer it.
  let minted;
  try {
    minted = await mintShopifyToken({ shop, clientId, clientSecret });
  } catch (err) {
    return NextResponse.json(
      { error: describeTokenError(err?.reason), reason: err?.reason || "refused" },
      { status: 400 },
    );
  }

  const granted = minted.scope ? minted.scope.split(",").map((s) => s.trim()).filter(Boolean) : [];

  /**
   * ⚠️ AN EMPTY SCOPE STRING MEANS "SHOPIFY DID NOT SAY", NOT "NOTHING GRANTED".
   * Treating silence as absence would greet a perfectly configured store with
   * "one permission is missing" and send them back to re-do a step they got
   * right. We only claim something is missing when Shopify actually enumerated
   * the scopes and ours was not among them.
   */
  const scopeKnown = granted.length > 0;
  const missing = scopeKnown ? REQUIRED_SCOPES.filter((s) => !granted.includes(s)) : [];

  /**
   * 2. Read the shop, for its name, currency and numeric id.
   *
   * ⚠️ A FAILURE HERE DOES NOT BLOCK THE CONNECTION, AND THAT IS THE LESSON FROM
   * THE OAUTH PATH. Shopify already told us the grant is good and which scopes it
   * carries; /shop.json is a convenience call for display fields. Refusing the
   * whole connection because one endpoint was unhappy would reproduce exactly the
   * failure we just spent a day diagnosing — a merchant who did everything right
   * and cannot connect. So we fall back to the shop domain as the identity and
   * save anyway.
   */
  let shopInfo = null;
  try {
    const client = createShopifyClient(shop, minted.accessToken);
    shopInfo = (await client.getShop()).shop;
  } catch (err) {
    console.warn("[shopify/connect-keys] getShop failed, saving without it:", err?.message);
  }

  // The one hard refusal: the store would not answer AND the grant demonstrably
  // carries nothing we read (or carries nothing we can even see). Anything less
  // than total ignorance gets saved, because a partly-working connection is
  // still worth more than sending somebody back through the walkthrough.
  if (!shopInfo && (!scopeKnown || missing.length === REQUIRED_SCOPES.length)) {
    return NextResponse.json(
      {
        error: "The keys worked but the app has no permissions. Add both scopes in Shopify, then click Release.",
        reason: "no_access",
      },
      { status: 400 },
    );
  }

  const identity = {
    id: shopInfo?.id ? String(shopInfo.id) : shop,
    name: shopInfo?.name || shop.replace(/\.myshopify\.com$/, ""),
  };

  /**
   * ⚠️ A MISSING SCOPE IS REPORTED, NOT REFUSED, AND THAT IS DELIBERATE. Somebody
   * who ticked read_products but not read_orders has a working connection that
   * imports products and cannot compute AOV. Rejecting it would throw away the
   * half that works and send them back through the whole walkthrough; saving it
   * and naming the gap lets them fix one checkbox. The connection is real either
   * way, so the row gets written either way.
   */

  // 3. Replace whatever was there. Same shape the OAuth callback writes, so
  //    every downstream reader (products, orders, revenue, hydration) is
  //    indifferent to which path connected the store.
  await supabase.from("user_integrations").delete().eq("user_id", user.id).eq("platform", "shopify");

  const { error: insertError } = await supabase.from("user_integrations").insert({
    user_id: user.id,
    platform: "shopify",
    platform_user_id: identity.id,
    platform_username: identity.name,
    access_token: minted.accessToken,
    // The long-lived half of the grant. See tokenGrant.js for why it lives in
    // the refresh_token column rather than a new one.
    refresh_token: clientSecret,
    token_expires_at: new Date(Date.now() + minted.expiresIn * 1000).toISOString(),
    scopes: granted,
    is_active: true,
    connected_at: new Date().toISOString(),
    last_synced_at: new Date().toISOString(),
    metadata: {
      shop_domain: shop,
      shop_name: identity.name,
      plan_name: shopInfo?.plan_name || null,
      currency: shopInfo?.currency || null,
      client_id: clientId,
      // How this store got connected. Worth knowing when the OAuth path is
      // eventually usable and these rows need migrating or leaving alone.
      auth_method: "client_credentials",
    },
  });

  if (insertError) {
    console.error("[shopify/connect-keys] insert failed:", insertError.message);
    return NextResponse.json({ error: "We could not save the connection. Try again." }, { status: 500 });
  }

  return NextResponse.json({
    connected: true,
    shopName: identity.name,
    currency: shopInfo?.currency || null,
    missingScopes: missing,
  });
}
