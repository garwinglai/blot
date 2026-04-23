/**
 * POST /api/customer-lists/:id/push-to-meta
 *
 * Uploads a previously-deferred customer list to Meta. Used when Meta wasn't
 * connected at initial upload time (status='pending_meta'). After Meta is
 * connected, the UI hits this route to complete the upload.
 *
 * For Shopify-sourced lists with no cached hashed_rows, we re-pull fresh from
 * the Shopify store before uploading — keeps the audience current and avoids
 * having to cache PII we can regenerate.
 */

import { NextResponse } from "next/server";
import crypto from "crypto";
import { getAuthUser } from "@/lib/utils/withAuth";
import { fetchAllCustomers, ShopifyScopeMissingError, ShopifyProtectedDataError } from "@/services/shopify/customers";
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

/**
 * Normalize stored hashed_rows into the positional [email, phone?] shape
 * Meta's standard (non-value) upload expects. Supports both the legacy
 * positional shape and the new object shape ({email, phone, ltv_cents}).
 */
function toPositionalEmailPhone(rows) {
  const out = [];
  for (const row of rows || []) {
    if (Array.isArray(row)) {
      if (row[0]) out.push(row[1] ? [row[0], row[1]] : [row[0]]);
      continue;
    }
    if (row?.email) {
      out.push(row.phone ? [row.email, row.phone] : [row.email]);
    }
  }
  return out;
}

export async function POST(request, { params }) {
  try {
    const { id: listId } = await params;
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: list, error: listError } = await supabase
      .from("customer_lists")
      .select("id, source, name, hashed_rows, row_count, meta_audience_id, status")
      .eq("id", listId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (listError || !list) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    if (list.status === "uploaded" && list.meta_audience_id) {
      // Idempotent — already done. Return existing state.
      return NextResponse.json({
        listId: list.id,
        status: "uploaded",
        audienceId: list.meta_audience_id,
      });
    }

    // Meta check
    const { data: metaIntegration } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      .maybeSingle();

    if (!metaIntegration) {
      return NextResponse.json(
        { error: "Meta not connected", code: "meta_not_connected" },
        { status: 400 }
      );
    }

    // Resolve hashed rows — use cache for CSV, re-pull fresh for Shopify.
    let hashedRows = list.hashed_rows;
    if (list.source === "shopify") {
      const { data: shopifyIntegration } = await supabase
        .from("user_integrations")
        .select("access_token, scopes, metadata")
        .eq("user_id", user.id)
        .eq("platform", "shopify")
        .eq("is_active", true)
        .maybeSingle();

      if (!shopifyIntegration) {
        return NextResponse.json(
          { error: "Shopify no longer connected", code: "shopify_not_connected" },
          { status: 400 }
        );
      }
      const scopes = shopifyIntegration.scopes || [];
      if (!scopes.includes("read_customers")) {
        return NextResponse.json(
          { error: "Shopify missing permission to read customers", code: "shopify_scope_missing", needsReauth: true },
          { status: 403 }
        );
      }
      try {
        const shopifyResult = await fetchAllCustomers(
          shopifyIntegration.metadata?.shop_domain,
          shopifyIntegration.access_token,
          user.id
        );
        hashedRows = hashCustomerRows(shopifyResult.customers);
      } catch (err) {
        if (err instanceof ShopifyProtectedDataError) {
          return NextResponse.json(
            {
              error: "Your Shopify app isn't approved to access customer email. Apply for Protected Customer Data access in the Shopify Partners Dashboard.",
              code: "shopify_protected_data",
              docsUrl: "https://shopify.dev/docs/apps/launch/protected-customer-data",
            },
            { status: 403 }
          );
        }
        if (err instanceof ShopifyScopeMissingError) {
          return NextResponse.json(
            { error: "Shopify denied the customer list request", code: "shopify_scope_missing", needsReauth: true },
            { status: 403 }
          );
        }
        throw err;
      }
    }

    if (!hashedRows || hashedRows.length === 0) {
      await supabase
        .from("customer_lists")
        .update({ status: "failed", updated_at: new Date().toISOString() })
        .eq("id", list.id);
      return NextResponse.json(
        { error: "No rows to upload", code: "no_rows" },
        { status: 400 }
      );
    }

    // Mark uploading, then call Meta.
    await supabase
      .from("customer_lists")
      .update({ status: "uploading", updated_at: new Date().toISOString() })
      .eq("id", list.id);

    // Phase 1 uploads a standard (non-value) audience. Phase 3 will add a
    // value-based upload path that consumes the object shape with LTV.
    const positionalRows = toPositionalEmailPhone(hashedRows);

    try {
      const result = await createAudienceFromList({
        accessToken: metaIntegration.access_token,
        adAccountId: metaIntegration.ad_account_id,
        name: list.name,
        hashedRows: positionalRows,
      });
      await supabase
        .from("customer_lists")
        .update({
          meta_audience_id: result.audienceId,
          row_count: hashedRows.length,
          shopify_last_synced_at: list.source === "shopify" ? new Date().toISOString() : undefined,
          status: "uploaded",
          updated_at: new Date().toISOString(),
        })
        .eq("id", list.id);

      return NextResponse.json({
        listId: list.id,
        status: "uploaded",
        audienceId: result.audienceId,
        rowCount: hashedRows.length,
        numReceived: result.numReceived,
        numInvalid: result.numInvalid,
      });
    } catch (err) {
      console.error("[customer-lists push-to-meta] Meta upload error:", err);
      // Revert back to pending_meta for retryable errors (TOS); mark failed otherwise.
      const revertStatus = err?.subcode === 1870090 ? "pending_meta" : "failed";
      await supabase
        .from("customer_lists")
        .update({ status: revertStatus, updated_at: new Date().toISOString() })
        .eq("id", list.id);

      if (err?.subcode === 1870090) {
        const tosUrl = `https://business.facebook.com/ads/manage/customaudiences/tos/?act=${metaIntegration.ad_account_id.replace(/^act_/, "")}`;
        return NextResponse.json(
          {
            listId: list.id,
            status: "pending_meta",
            code: "meta_tos_not_accepted",
            tosUrl,
            error: "Meta requires you to accept the Custom Audience Terms before uploading a customer list. Click the link to accept, then retry.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { listId: list.id, status: "failed", error: err?.message || "Meta upload failed" },
        { status: 500 }
      );
    }
  } catch (err) {
    console.error("[customer-lists push-to-meta] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to push list" }, { status: 500 });
  }
}
