/**
 * POST /api/customer-lists/:id/resync
 *
 * Refresh a saved Shopify-sourced list with the latest customer data from
 * Shopify, re-uploading users to the SAME Meta audience objects we created
 * earlier. No new Meta audiences are created — Meta's user-upload API is
 * idempotent on hashed identifiers, so duplicates are handled server-side
 * and the LAL auto-refreshes as its source changes.
 *
 * CSV lists have no upstream source to re-pull from; this endpoint rejects
 * them with 400 so the UI can gate the refresh button to Shopify lists only.
 */

import { NextResponse } from "next/server";
import crypto from "crypto";
import { getAuthUser } from "@/lib/utils/withAuth";
import {
  fetchAllCustomers,
  ShopifyScopeMissingError,
  ShopifyProtectedDataError,
} from "@/services/shopify/customers";
import {
  addUsersToAudience,
  addValueBasedUsersToAudience,
} from "@/services/meta/customAudiences";
import { logEvent } from "@/lib/utils/eventLog";

function hashValue(value) {
  if (!value) return null;
  const normalized = String(value).toLowerCase().trim();
  if (!normalized) return null;
  return crypto.createHash("sha256").update(normalized).digest("hex");
}

function hashCustomerRows(rows) {
  const hashed = [];
  const stats = { input: rows.length, no_email_dropped: 0, value_rows: 0, zero_ltv_stripped: 0 };
  for (const row of rows) {
    const emailHash = hashValue(row.email);
    if (!emailHash) { stats.no_email_dropped += 1; continue; }
    const phoneHash = hashValue(row.phone);
    const entry = { email: emailHash };
    if (phoneHash) entry.phone = phoneHash;
    if (row.ltv_cents != null && Number.isFinite(Number(row.ltv_cents))) {
      const ltvCents = Math.round(Number(row.ltv_cents));
      if (ltvCents > 0) {
        entry.ltv_cents = ltvCents;
        stats.value_rows += 1;
      } else {
        stats.zero_ltv_stripped += 1;
      }
    }
    hashed.push(entry);
  }
  return { hashed, stats };
}

function toPositionalEmailPhone(rows) {
  const out = [];
  for (const row of rows || []) {
    if (row?.email) {
      out.push(row.phone ? [row.email, row.phone] : [row.email]);
    }
  }
  return out;
}

export async function POST(_request, { params }) {
  try {
    const { id: listId } = await params;
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: list, error: listError } = await supabase
      .from("customer_lists")
      .select(
        "id, source, name, past_customers_audience_id, value_based_audience_id, has_value_column, currency, status"
      )
      .eq("id", listId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (listError || !list) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    if (list.source !== "shopify") {
      return NextResponse.json(
        { error: "Refresh is only available for Shopify lists", code: "csv_cannot_resync" },
        { status: 400 }
      );
    }

    if (!list.past_customers_audience_id) {
      return NextResponse.json(
        { error: "This list hasn't been uploaded to Meta yet. Push it to Meta first.", code: "no_meta_audience" },
        { status: 400 }
      );
    }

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

    // Pull fresh Shopify customers.
    let rawCustomers;
    try {
      const shopifyResult = await fetchAllCustomers(
        shopifyIntegration.metadata?.shop_domain,
        shopifyIntegration.access_token,
        user.id
      );
      rawCustomers = shopifyResult.customers;
    } catch (err) {
      if (err instanceof ShopifyProtectedDataError) {
        return NextResponse.json(
          { error: "Shopify Protected Customer Data not approved", code: "shopify_protected_data" },
          { status: 403 }
        );
      }
      if (err instanceof ShopifyScopeMissingError) {
        return NextResponse.json(
          { error: "Shopify denied the customer read request", code: "shopify_scope_missing", needsReauth: true },
          { status: 403 }
        );
      }
      throw err;
    }

    const { hashed: hashedRows } = hashCustomerRows(rawCustomers || []);
    if (hashedRows.length === 0) {
      return NextResponse.json(
        { error: "No valid customers returned from Shopify", code: "no_valid_emails" },
        { status: 400 }
      );
    }

    // Meta's user-upload endpoint is idempotent on hashed identifiers:
    // already-uploaded rows are ignored, new rows get added. We re-upload
    // everything; Meta handles dedup + LAL refresh internally.
    const meta = await getMetaAccessToken(supabase, user.id);
    if (!meta) {
      return NextResponse.json(
        { error: "Meta not connected", code: "meta_not_connected" },
        { status: 400 }
      );
    }

    // Step 1 — append to the Past Customers audience (standard schema).
    const positionalRows = toPositionalEmailPhone(hashedRows);
    await addUsersToAudience(meta.access_token, list.past_customers_audience_id, positionalRows);

    // Step 2 — append to the Value-Based audience if present. Rows without
    // LTV are passed with ltv_cents=0 (Meta accepts them for membership).
    if (list.value_based_audience_id && list.has_value_column) {
      try {
        await addValueBasedUsersToAudience(
          meta.access_token,
          list.value_based_audience_id,
          hashedRows.map((r) => ({ email: r.email, phone: r.phone, ltv_cents: r.ltv_cents || 0 }))
        );
      } catch (err) {
        await logEvent({
          level: "warn",
          source: "customer-lists",
          eventType: "meta.value_based_resync_failed",
          message: "Value-based audience resync failed; standard audience resync still succeeded",
          context: { listId: list.id, err: err?.message, subcode: err?.subcode },
          userId: user.id,
        });
      }
    }

    // Persist new hashed rows + timestamp. LAL auto-refreshes on Meta's side
    // since its source audience got new members.
    const now = new Date().toISOString();
    await supabase
      .from("customer_lists")
      .update({
        hashed_rows: hashedRows,
        row_count: hashedRows.length,
        shopify_last_synced_at: now,
        updated_at: now,
      })
      .eq("id", list.id);

    await logEvent({
      level: "info",
      source: "customer-lists",
      eventType: "shopify.resync_completed",
      message: `Resynced Shopify list — ${hashedRows.length} customers uploaded to Meta`,
      context: { listId: list.id, row_count: hashedRows.length },
      userId: user.id,
    });

    return NextResponse.json({
      listId: list.id,
      rowCount: hashedRows.length,
      shopifyLastSyncedAt: now,
    });
  } catch (err) {
    console.error("[customer-lists resync] error:", err);
    return NextResponse.json({ error: err?.message || "Resync failed" }, { status: 500 });
  }
}

async function getMetaAccessToken(supabase, userId) {
  const { data } = await supabase
    .from("user_integrations")
    .select("access_token")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null)
    .maybeSingle();
  return data || null;
}
