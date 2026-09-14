/**
 * POST /api/customer-lists/:id/resync
 *
 * Re-upload a saved customer list to its existing Meta audience objects.
 *   - Shopify lists: fetch fresh customers from Shopify and push the latest
 *     state to Meta. This is the "refresh" flow surfaced as the per-row
 *     button in Brand Kit → Customers.
 *   - CSV lists: reuse the hashed_rows cached in the DB. There's no upstream
 *     to re-pull from. Used by the post-TOS-acceptance retry flow when a
 *     pending_meta list needs to be pushed again now that Meta accepts.
 *
 * Either way, no new Meta audiences are created — Meta's user-upload API is
 * idempotent on hashed identifiers, so duplicates are handled server-side
 * and the LAL auto-refreshes as its source audience changes.
 */

import { NextResponse } from "next/server";
import { getValidToken } from "@/services/integrations";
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
        "id, source, name, past_customers_audience_id, value_based_audience_id, has_value_column, currency, status, hashed_rows"
      )
      .eq("id", listId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (listError || !list) {
      return NextResponse.json({ error: "List not found" }, { status: 404 });
    }

    if (!list.past_customers_audience_id) {
      return NextResponse.json(
        { error: "This list hasn't been uploaded to Meta yet. Push it to Meta first.", code: "no_meta_audience" },
        { status: 400 }
      );
    }

    // Source the rows: Shopify lists pull fresh from upstream; CSV lists
    // reuse the hashed_rows cached in the DB at original-upload time.
    let hashedRows;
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

      // ⚠️ Gateway, not the row. A client-credentials store's token lives 24
      // hours, so the stored copy is usually stale.
      const { token: shopifyToken, error: shopifyTokenError } = await getValidToken(
        supabase,
        user.id,
        "shopify",
      );
      if (shopifyTokenError) {
        return NextResponse.json(
          { error: "Reconnect Shopify in Settings", code: "shopify_not_connected", needsReauth: true },
          { status: 400 },
        );
      }

      let rawCustomers;
      try {
        const shopifyResult = await fetchAllCustomers(
          shopifyIntegration.metadata?.shop_domain,
          shopifyToken,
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

      ({ hashed: hashedRows } = hashCustomerRows(rawCustomers || []));
      if (hashedRows.length === 0) {
        return NextResponse.json(
          { error: "No valid customers returned from Shopify", code: "no_valid_emails" },
          { status: 400 }
        );
      }
    } else {
      // CSV list — replay from cached hashed_rows. Used by the post-TOS
      // retry flow when the original upload was blocked on TOS acceptance.
      hashedRows = Array.isArray(list.hashed_rows) ? list.hashed_rows : [];
      if (hashedRows.length === 0) {
        return NextResponse.json(
          { error: "No cached customer data for this CSV list. Re-upload the file.", code: "no_cached_rows" },
          { status: 400 }
        );
      }
    }

    // Meta's user-upload endpoint is idempotent on hashed identifiers:
    // already-uploaded rows are ignored, new rows get added. We re-upload
    // everything; Meta handles dedup + LAL refresh internally.
    const metaIntegration = await getMetaIntegration(supabase, user.id);
    if (!metaIntegration) {
      return NextResponse.json(
        { error: "Meta not connected", code: "meta_not_connected" },
        { status: 400 }
      );
    }

    try {
      // Step 1 — append to the Past Customers audience (standard schema).
      const positionalRows = toPositionalEmailPhone(hashedRows);
      await addUsersToAudience(metaIntegration.access_token, list.past_customers_audience_id, positionalRows);

      // Step 2 — append to the Value-Based audience if present. Rows without
      // LTV are passed with ltv_cents=0 (Meta accepts them for membership).
      if (list.value_based_audience_id && list.has_value_column) {
        try {
          await addValueBasedUsersToAudience(
            metaIntegration.access_token,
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
    } catch (err) {
      // TOS not accepted on Meta. Revert the persistent flag (the user may
      // have clicked "I've accepted" without completing acceptance on
      // Facebook) and surface the same code the POST route uses so the UI
      // can re-open the TOS modal with a clarifying error.
      if (err?.subcode === 1870090) {
        if (metaIntegration?.metadata?.custom_audience_tos_accepted_at) {
          const { custom_audience_tos_accepted_at: _stale, ...rest } = metaIntegration.metadata;
          void _stale;
          await supabase
            .from("user_integrations")
            .update({ metadata: rest })
            .eq("user_id", user.id)
            .eq("platform", "meta")
            .eq("ad_account_id", metaIntegration.ad_account_id);
        }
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
      throw err;
    }

    // Persist new hashed rows + flip status back to "uploaded" since Meta
    // accepted the push. LAL auto-refreshes on Meta's side since its source
    // audience got new members. shopify_last_synced_at is only stamped for
    // Shopify lists — CSV lists have no upstream sync timestamp.
    const now = new Date().toISOString();
    const updateFields = {
      hashed_rows: hashedRows,
      row_count: hashedRows.length,
      status: "uploaded",
      updated_at: now,
    };
    if (list.source === "shopify") updateFields.shopify_last_synced_at = now;
    await supabase
      .from("customer_lists")
      .update(updateFields)
      .eq("id", list.id);

    // Backfill TOS-acceptance timestamp on first successful push. Catches
    // users who accepted on Facebook before we started persisting the flag.
    if (!metaIntegration?.metadata?.custom_audience_tos_accepted_at) {
      await supabase
        .from("user_integrations")
        .update({
          metadata: {
            ...(metaIntegration?.metadata || {}),
            custom_audience_tos_accepted_at: new Date().toISOString(),
          },
        })
        .eq("user_id", user.id)
        .eq("platform", "meta")
        .eq("ad_account_id", metaIntegration.ad_account_id);
    }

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
      status: "uploaded",
      rowCount: hashedRows.length,
      shopifyLastSyncedAt: now,
    });
  } catch (err) {
    console.error("[customer-lists resync] error:", err);
    return NextResponse.json({ error: err?.message || "Resync failed" }, { status: 500 });
  }
}

async function getMetaIntegration(supabase, userId) {
  const { data } = await supabase
    .from("user_integrations")
    .select("access_token, ad_account_id, metadata")
    .eq("user_id", userId)
    .eq("platform", "meta")
    .eq("is_active", true)
    .not("ad_account_id", "is", null)
    .maybeSingle();
  return data || null;
}
