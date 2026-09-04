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
import { getValidToken } from "@/services/integrations";
import crypto from "crypto";
import { getAuthUser } from "@/lib/utils/withAuth";
import { fetchAllCustomers, ShopifyScopeMissingError, ShopifyProtectedDataError } from "@/services/shopify/customers";
import {
  createAudienceFromList,
  createValueBasedAudience,
  createLookalike,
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

/**
 * Normalize stored hashed_rows into the object shape needed by the value-
 * based upload path. Includes ltv_cents when present.
 */
function toValueBasedRows(rows) {
  const out = [];
  for (const row of rows || []) {
    if (Array.isArray(row)) {
      if (row[0]) out.push({ email: row[0], phone: row[1] || undefined, ltv_cents: 0 });
      continue;
    }
    if (row?.email) {
      out.push({
        email: row.email,
        phone: row.phone,
        ltv_cents: Number(row.ltv_cents) || 0,
      });
    }
  }
  return out;
}

/**
 * Resolve LAL target countries from stored / provided values.
 * Priority:
 *   1. body.geo passed from the UI
 *   2. list.lookalike_countries (set on a prior attempt)
 *   3. fallback: ["US"]
 */
function resolveLookalikeCountriesForRetry(bodyGeo, listCountries) {
  if (bodyGeo?.countries?.length) return bodyGeo.countries.map((c) => String(c).toUpperCase());
  if (bodyGeo?.country) return [String(bodyGeo.country).toUpperCase()];
  if (Array.isArray(listCountries) && listCountries.length > 0) return listCountries;
  return ["US"];
}

export async function POST(request, { params }) {
  try {
    const { id: listId } = await params;
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Optional body: geo for LAL targeting. Usually passed on the first
    // upload; on retry the stored lookalike_countries is the fallback.
    let body = {};
    try { body = await request.json(); } catch { /* no body is fine */ }

    const { data: list, error: listError } = await supabase
      .from("customer_lists")
      .select("id, source, name, hashed_rows, row_count, meta_audience_id, has_value_column, currency, lookalike_countries, status")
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
      // ⚠️ GATEWAY, NOT THE ROW. A client-credentials store's token lives 24
      // hours, so the stored copy is usually stale. getValidToken mints a fresh
      // one and flags a dead connection for Settings.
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
      try {
        const shopifyResult = await fetchAllCustomers(
          shopifyIntegration.metadata?.shop_domain,
          shopifyToken,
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

    // Build the full 3-audience set (past customers, value-based seed, 1% LAL).
    // Step 1 throws on TOS/permission issues; steps 2+3 are individually
    // fault-tolerant.
    const positionalRows = toPositionalEmailPhone(hashedRows);
    const lookalikeCountries = resolveLookalikeCountriesForRetry(body?.geo, list.lookalike_countries);

    try {
      // Step 1 — Past Customers CA (standard).
      const past = await createAudienceFromList({
        accessToken: metaIntegration.access_token,
        adAccountId: metaIntegration.ad_account_id,
        name: list.name,
        hashedRows: positionalRows,
      });

      // Step 2 — Value-Based Seed CA (only when we have LTV + currency).
      let valueBasedAudienceId = null;
      if (list.has_value_column && list.currency) {
        try {
          const vb = await createValueBasedAudience({
            accessToken: metaIntegration.access_token,
            adAccountId: metaIntegration.ad_account_id,
            name: list.name,
            rows: toValueBasedRows(hashedRows),
            currency: list.currency,
          });
          valueBasedAudienceId = vb.audienceId;
        } catch (err) {
          await logEvent({
            level: "warn",
            source: "customer-lists",
            eventType: "meta.value_based_ca_failed",
            message: "Value-based Custom Audience creation failed on retry",
            context: { listId: list.id, err: err?.message, subcode: err?.subcode },
            userId: user.id,
          });
        }
      }

      // Step 3 — 1% Lookalike. Prefer value-based seed when present.
      let lookalikeAudienceId = null;
      let lookalikeSource = null;
      const seedId = valueBasedAudienceId || past.audienceId;
      const seedLabel = valueBasedAudienceId ? "value_based" : "standard";
      try {
        const lal = await createLookalike({
          accessToken: metaIntegration.access_token,
          adAccountId: metaIntegration.ad_account_id,
          name: list.name,
          sourceAudienceId: seedId,
          countries: lookalikeCountries,
          ratio: 0.01,
        });
        lookalikeAudienceId = lal.audienceId;
        lookalikeSource = seedLabel;
      } catch (err) {
        await logEvent({
          level: "info",
          source: "customer-lists",
          eventType: "meta.lookalike_deferred",
          message: "Lookalike creation failed on retry; will retry at plan push time",
          context: { listId: list.id, err: err?.message, seedLabel, countries: lookalikeCountries },
          userId: user.id,
        });
      }

      await supabase
        .from("customer_lists")
        .update({
          meta_audience_id: past.audienceId,
          past_customers_audience_id: past.audienceId,
          value_based_audience_id: valueBasedAudienceId,
          lookalike_audience_id: lookalikeAudienceId,
          lookalike_source: lookalikeSource,
          lookalike_countries: lookalikeCountries,
          row_count: hashedRows.length,
          shopify_last_synced_at: list.source === "shopify" ? new Date().toISOString() : undefined,
          status: "uploaded",
          updated_at: new Date().toISOString(),
        })
        .eq("id", list.id);

      return NextResponse.json({
        listId: list.id,
        status: "uploaded",
        audienceId: past.audienceId,  // legacy field name
        pastCustomersAudienceId: past.audienceId,
        valueBasedAudienceId,
        lookalikeAudienceId,
        lookalikeSource,
        rowCount: hashedRows.length,
        numReceived: past.numReceived,
        numInvalid: past.numInvalid,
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
