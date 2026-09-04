/**
 * Shopify → Meta custom-audience sync.
 * POST /api/shopify/customers/sync
 *
 * Pulls the user's Shopify customers, hashes email + phone, uploads to a new
 * Meta Custom Audience on their ad account. Returns the same shape as the
 * CSV upload path so the intake UI can reuse its result rendering.
 *
 * Scope check: integrations authorized before we added `read_customers` can't
 * call Shopify's customers endpoint. We return a `shopify_scope_missing`
 * error code so the UI can prompt the user to re-authorize.
 */

import { NextResponse } from "next/server";
import crypto from "crypto";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getMetaIntegration } from "@/lib/utils/getMetaIntegration";
import { getValidToken } from "@/services/integrations";
import { fetchAllCustomers, ShopifyScopeMissingError } from "@/services/shopify/customers";
import { createAudienceFromList } from "@/services/meta/customAudiences";

function hashValue(value) {
  if (!value) return null;
  const normalized = String(value).toLowerCase().trim();
  if (!normalized) return null;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function hashCustomerRows(rows) {
  const hashed = [];
  for (const row of rows) {
    const email = hashValue(row.email);
    if (!email) continue;
    const phone = hashValue(row.phone);
    hashed.push(phone ? [email, phone] : [email]);
  }
  return hashed;
}

export async function POST() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Shopify integration lookup — scope check is done here before touching
    // the Shopify API so we can short-circuit with a clean re-auth prompt.
    const { data: shopifyIntegration } = await supabase
      .from("user_integrations")
      .select("access_token, scopes, metadata")
      .eq("user_id", user.id)
      .eq("platform", "shopify")
      .eq("is_active", true)
      .maybeSingle();

    if (!shopifyIntegration) {
      return NextResponse.json(
        { error: "Shopify not connected", code: "shopify_not_connected" },
        { status: 400 }
      );
    }

    const scopes = shopifyIntegration.scopes || [];
    if (!scopes.includes("read_customers")) {
      return NextResponse.json(
        {
          error: "Shopify integration is missing permission to read customers",
          code: "shopify_scope_missing",
          needsReauth: true,
        },
        { status: 403 }
      );
    }

    const shop = shopifyIntegration.metadata?.shop_domain;
    if (!shop) {
      return NextResponse.json(
        { error: "Shopify shop domain missing", code: "shopify_config_error" },
        { status: 500 }
      );
    }

    // Meta integration — we need an ad account to create the audience against.
    const { integration: metaIntegration, error: metaError, status } = await getMetaIntegration();
    if (metaError) return NextResponse.json({ error: metaError }, { status });

    // Fetch + hash customers. ShopifyScopeMissingError can still fire if the
    // scopes array says read_customers is granted but Shopify rejects the
    // call (token revoked, app uninstalled, etc.).
    let customers;
    try {
      // ⚠️ THE TOKEN COMES FROM THE GATEWAY, NOT THE ROW. Client-credentials
      // stores hold a 24-hour token, so the row's copy is stale most of the
      // time; getValidToken mints a fresh one when it is close to expiring.
      const { token, error: tokenError } = await getValidToken(supabase, user.id, "shopify");
      if (tokenError) {
        return NextResponse.json(
          { error: "Reconnect Shopify in Settings", code: "shopify_not_connected", needsReauth: true },
          { status: 400 },
        );
      }
      customers = await fetchAllCustomers(shop, token);
    } catch (err) {
      if (err instanceof ShopifyScopeMissingError) {
        return NextResponse.json(
          {
            error: "Shopify denied the customer list request",
            code: "shopify_scope_missing",
            needsReauth: true,
          },
          { status: 403 }
        );
      }
      throw err;
    }

    if (customers.length === 0) {
      return NextResponse.json(
        { error: "No customers with emails found in Shopify", code: "no_customers" },
        { status: 400 }
      );
    }

    const hashedRows = hashCustomerRows(customers);
    if (hashedRows.length === 0) {
      return NextResponse.json(
        { error: "No valid emails to hash", code: "no_valid_emails" },
        { status: 400 }
      );
    }

    const shopName = shopifyIntegration.metadata?.shop_name || "Shopify";
    const result = await createAudienceFromList({
      accessToken: metaIntegration.access_token,
      adAccountId: metaIntegration.ad_account_id,
      name: `${shopName} customers`,
      hashedRows,
    });

    return NextResponse.json({
      audienceId: result.audienceId,
      numReceived: result.numReceived,
      numInvalid: result.numInvalid,
      totalRows: customers.length,
      hashedRows: hashedRows.length,
      source: "shopify",
    });
  } catch (err) {
    console.error("[Shopify Customers Sync] error:", err);
    return NextResponse.json(
      { error: err?.message || "Failed to sync Shopify customers" },
      { status: 500 }
    );
  }
}
