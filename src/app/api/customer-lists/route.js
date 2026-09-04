/**
 * Customer Lists API
 * GET  /api/customer-lists             — list user's saved audiences (most recent first)
 * POST /api/customer-lists             — create from CSV rows or Shopify source
 *
 * When Meta is connected, POST uploads immediately and stores meta_audience_id.
 * When Meta is NOT connected, POST saves the hashed rows with status="pending_meta".
 * The deferred lists can later be pushed via POST /api/customer-lists/:id/push-to-meta.
 *
 * Hashing happens server-side so client never sees raw PII.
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

/**
 * Convert raw customer rows into the hashed storage shape.
 *
 * Input row shape: { email, phone?, ltv_cents? }
 * Output row shape: { email: <sha256>, phone?: <sha256>, ltv_cents?: number }
 *
 * Rules:
 *   - Email is required (drop rows without one); hashed as SHA-256, lowercased + trimmed.
 *   - Phone is optional; hashed when present.
 *   - LTV is optional; stored plaintext (Meta requires the value column in
 *     plaintext). Zero or negative values are dropped from the value signal
 *     (row still stored without an ltv_cents field). Caller decides if any
 *     non-null LTV anywhere means the list has a value column.
 *
 * Returns: { hashed, stats } where stats reports what was filtered.
 */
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

/**
 * Convert our object-shape hashed rows back into the positional shape
 * ([email, phone?]) that Meta's standard CUSTOM audience upload expects.
 * Used for Phase 1 non-value uploads. Phase 3 will introduce a separate
 * value-based upload path that consumes the object shape directly with an
 * LTV schema column.
 *
 * Also tolerates legacy positional-array rows for backward compatibility
 * during the rollout.
 */
function hashedRowsToPositionalEmailPhone(rows) {
  const out = [];
  for (const row of rows || []) {
    if (Array.isArray(row)) {
      // legacy positional: [email] or [email, phone]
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
 * Normalize a user's intake geo into the ISO country codes Meta's LAL API
 * expects. Handles the four intake geo.type variants:
 *   - nationwide (single country)          → [country]
 *   - nationwide (multi)                   → countries[]
 *   - states (state codes inside a country) → [primary_country || "US"]
 *   - custom_locations (radius targeting)   → [primary_country || "US"]
 *
 * LAL targeting is about WHERE the campaign runs (not where the source list
 * comes from). Our source of truth is the user's intake geo.
 *
 * @param {Object|null} geo — intake answers.geo
 * @returns {string[]} non-empty array of 2-letter ISO country codes
 */
function resolveLookalikeCountries(geo) {
  if (!geo || typeof geo !== "object") return ["US"];
  if (Array.isArray(geo.countries) && geo.countries.length > 0) {
    return geo.countries.map((c) => String(c).toUpperCase());
  }
  if (geo.country) return [String(geo.country).toUpperCase()];
  return ["US"];
}

/**
 * Orchestrate creation of up to 3 Meta audience objects from one saved list:
 *   1. Past Customers CA — standard, email+phone schema (always)
 *   2. Value-Based Seed CA — with LTV schema (only when hasValueColumn)
 *   3. 1% Lookalike — from value-based seed when available, else from standard
 *
 * Each step is individually fault-tolerant: a failure in (2) or (3) doesn't
 * prevent (1)'s ID from being persisted. Failures are logged to event_logs.
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.adAccountId
 * @param {string} params.listName — display name, used in audience labels
 * @param {Array<{email: string, phone?: string, ltv_cents?: number}>} params.hashedRows
 * @param {boolean} params.hasValueColumn
 * @param {string|null} params.currency — ISO 4217, required for value-based
 * @param {string[]} params.lookalikeCountries — already resolved
 * @param {string} params.userId — for log scoping
 * @returns {Promise<{
 *   pastCustomersAudienceId: string,
 *   valueBasedAudienceId: string|null,
 *   lookalikeAudienceId: string|null,
 *   lookalikeSource: "value_based" | "standard" | null,
 *   numReceived: number,
 *   numInvalid: number,
 * }>}
 * @throws the underlying error from step 1 (so the caller can surface TOS etc.)
 */
async function buildMetaAudienceSet({
  accessToken, adAccountId, listName, hashedRows, hasValueColumn, currency,
  lookalikeCountries, userId,
}) {
  // Step 1 — Past Customers (standard CA). The caller handles errors (TOS, etc.).
  const positionalRows = hashedRowsToPositionalEmailPhone(hashedRows);
  const past = await createAudienceFromList({
    accessToken,
    adAccountId,
    name: listName,
    hashedRows: positionalRows,
  });

  // Step 2 — Value-Based Seed (only when we have LTV data + currency).
  let valueBasedAudienceId = null;
  if (hasValueColumn && currency) {
    try {
      const vb = await createValueBasedAudience({
        accessToken,
        adAccountId,
        name: listName,
        rows: objectsWithLtv(hashedRows),
        currency,
      });
      valueBasedAudienceId = vb.audienceId;
    } catch (err) {
      await logEvent({
        level: "warn",
        source: "customer-lists",
        eventType: "meta.value_based_ca_failed",
        message: "Value-based Custom Audience creation failed; proceeding with standard CA only",
        context: { err: err?.message, subcode: err?.subcode, listName },
        userId,
      });
    }
  }

  // Step 3 — Lookalike. Pick the best seed, fall through if unavailable.
  let lookalikeAudienceId = null;
  let lookalikeSource = null;
  const seedId = valueBasedAudienceId || past.audienceId;
  const seedLabel = valueBasedAudienceId ? "value_based" : "standard";
  try {
    const lal = await createLookalike({
      accessToken,
      adAccountId,
      name: listName,
      sourceAudienceId: seedId,
      countries: lookalikeCountries,
      ratio: 0.01,
    });
    lookalikeAudienceId = lal.audienceId;
    lookalikeSource = seedLabel;
  } catch (err) {
    // Common: source has <100 matches yet, Meta refuses. Normal — LAL will
    // be retried at plan-push time (Phase 8) when matching has finished.
    await logEvent({
      level: "info",
      source: "customer-lists",
      eventType: "meta.lookalike_deferred",
      message: "Lookalike creation failed or deferred; will retry at plan push time",
      context: {
        err: err?.message,
        subcode: err?.subcode,
        seedLabel,
        countries: lookalikeCountries,
      },
      userId,
    });
  }

  return {
    pastCustomersAudienceId: past.audienceId,
    valueBasedAudienceId,
    lookalikeAudienceId,
    lookalikeSource,
    numReceived: past.numReceived,
    numInvalid: past.numInvalid,
  };
}

/**
 * Pull the object-shape rows out of the stored hashed_rows array. Used for
 * value-based upload, which needs ltv_cents alongside email/phone.
 */
function objectsWithLtv(rows) {
  const out = [];
  for (const row of rows || []) {
    if (Array.isArray(row)) {
      // Legacy positional rows have no LTV — include them with zero value
      // so membership is preserved even though they don't contribute to the
      // value signal.
      if (row[0]) out.push({ email: row[0], phone: row[1] || undefined, ltv_cents: 0 });
      continue;
    }
    if (row?.email) out.push({ email: row.email, phone: row.phone, ltv_cents: Number(row.ltv_cents) || 0 });
  }
  return out;
}

/**
 * Classify viability tier from Meta's approximate_count. Same thresholds as
 * buildAudienceConfig uses downstream so the UI label matches plan behavior.
 */
function classifyViability(matchCount) {
  if (matchCount == null || matchCount < 0) return "processing";
  if (matchCount < 100) return "skip";
  if (matchCount < 500) return "marginal";
  if (matchCount >= 10000) return "strong";
  return "useful";
}

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data, error } = await supabase
      .from("customer_lists")
      .select("id, source, name, row_count, meta_audience_id, meta_match_count, meta_delivery_status, meta_operation_status, meta_match_count_is_floor, meta_viability, shopify_last_synced_at, status, has_value_column, currency, past_customers_audience_id, value_based_audience_id, lookalike_audience_id, lookalike_source, lookalike_countries, created_at, updated_at")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (error) {
      console.error("[customer-lists GET] DB error:", error);
      return NextResponse.json({ error: "Failed to load lists" }, { status: 500 });
    }

    return NextResponse.json({ lists: data || [] });
  } catch (err) {
    console.error("[customer-lists GET] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to load lists" }, { status: 500 });
  }
}

export async function POST(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const { source, name, customers, geo } = body;

    if (!source || !["csv", "shopify"].includes(source)) {
      return NextResponse.json({ error: "source must be 'csv' or 'shopify'" }, { status: 400 });
    }

    // Gather the raw customer rows — either provided (CSV) or fetched (Shopify).
    // Raw row shape: { email, phone?, ltv_cents? }
    // listCurrency is only set when LTV is present; required by our DB check
    // constraint and by Meta's audience-level currency requirement.
    let rawCustomers;
    let listCurrency = null;
    let shopifyDomain = null;
    if (source === "csv") {
      if (!Array.isArray(customers) || customers.length === 0) {
        return NextResponse.json({ error: "customers[] required for CSV source" }, { status: 400 });
      }
      rawCustomers = customers;
      // CSV path: assume USD for value column. User sees this disclosure in
      // the ExampleModal. Will be made user-selectable in a later phase.
      if (customers.some((c) => c.ltv_cents != null)) {
        listCurrency = "USD";
      }
    } else {
      // Shopify path — pull via integration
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
          { error: "Shopify integration is missing permission to read customers", code: "shopify_scope_missing", needsReauth: true },
          { status: 403 }
        );
      }
      shopifyDomain = shopifyIntegration.metadata?.shop_domain;
      if (!shopifyDomain) {
        return NextResponse.json(
          { error: "Shopify shop domain missing", code: "shopify_config_error" },
          { status: 500 }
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
        const shopifyResult = await fetchAllCustomers(shopifyDomain, shopifyToken, user.id);
        rawCustomers = shopifyResult.customers;
        // Set list currency if any customers have LTV > 0. Meta requires one
        // currency per value-based audience; Shopify's customer.amountSpent
        // is returned in shop currency regardless of order-level currency.
        if (rawCustomers.some((c) => c.ltv_cents > 0)) {
          listCurrency = shopifyResult.currency || "USD";
        }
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

    const { hashed: hashedRows, stats: hashStats } = hashCustomerRows(rawCustomers || []);
    if (hashedRows.length === 0) {
      return NextResponse.json(
        { error: "No valid email addresses found", code: "no_valid_emails" },
        { status: 400 }
      );
    }

    // Value-based audience is only created when we actually have value data
    // AND a currency. If ltv was sent but all rows were zero / invalid, fall
    // back to a standard (non-value) audience.
    const hasValueColumn = hashStats.value_rows > 0 && !!listCurrency;
    const storedCurrency = hasValueColumn ? listCurrency : null;

    if (hashStats.zero_ltv_stripped > 0) {
      await logEvent({
        level: "info",
        source: "customer-lists",
        eventType: "ltv.zero_values_dropped",
        message: `${hashStats.zero_ltv_stripped} rows had zero/invalid LTV and were stored without a value signal`,
        context: { source, zero_count: hashStats.zero_ltv_stripped, total: hashStats.input },
        userId: user.id,
      });
    }

    // Check Meta connection. If present, we upload now; otherwise we defer.
    const { data: metaIntegration } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id, token_expires_at")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      .maybeSingle();

    const listName = name || (source === "shopify" ? "Shopify customers" : "Uploaded customer list");
    const now = new Date().toISOString();

    // Seed the list row first so we have an ID to return even when Meta is
    // offline. If Meta is connected, we follow up with the upload and patch
    // the same row.
    //
    // hashed_rows is kept for CSV lists (we need to re-upload if Meta wasn't
    // connected at intake) and also for Shopify lists now — we cache the
    // hashed rows so downstream consumers (cohort math, value-based audience
    // creation) don't need to re-pull from Shopify every time.
    const { data: created, error: insertError } = await supabase
      .from("customer_lists")
      .insert({
        user_id: user.id,
        source,
        name: listName,
        hashed_rows: hashedRows,
        row_count: hashedRows.length,
        has_value_column: hasValueColumn,
        currency: storedCurrency,
        shopify_last_synced_at: source === "shopify" ? now : null,
        status: metaIntegration ? "uploading" : "pending_meta",
      })
      .select("id")
      .single();

    if (insertError) {
      console.error("[customer-lists POST] insert error:", insertError);
      return NextResponse.json({ error: "Failed to save list" }, { status: 500 });
    }

    // Meta not connected — defer. Return the saved list so the UI can confirm
    // + surface the confidence signal (row count).
    if (!metaIntegration) {
      return NextResponse.json({
        listId: created.id,
        status: "pending_meta",
        source,
        rowCount: hashedRows.length,
        name: listName,
      });
    }

    // Meta connected — build the full audience set (past customers, value-
    // based seed, 1% LAL) in one orchestrated call. Step 1 failures surface
    // as thrown errors (TOS, etc.); steps 2+3 are individually fault-tolerant.
    const lookalikeCountries = resolveLookalikeCountries(geo);
    try {
      const result = await buildMetaAudienceSet({
        accessToken: metaIntegration.access_token,
        adAccountId: metaIntegration.ad_account_id,
        listName,
        hashedRows,
        hasValueColumn,
        currency: storedCurrency,
        lookalikeCountries,
        userId: user.id,
      });

      await supabase
        .from("customer_lists")
        .update({
          // Keep legacy meta_audience_id populated for backward compat with
          // any code path that still reads it. New readers use the three
          // phase-3 columns.
          meta_audience_id: result.pastCustomersAudienceId,
          past_customers_audience_id: result.pastCustomersAudienceId,
          value_based_audience_id: result.valueBasedAudienceId,
          lookalike_audience_id: result.lookalikeAudienceId,
          lookalike_source: result.lookalikeSource,
          lookalike_countries: lookalikeCountries,
          status: "uploaded",
          updated_at: new Date().toISOString(),
        })
        .eq("id", created.id);

      // Backfill TOS-acceptance timestamp on first successful push. Catches
      // users who accepted on Facebook before we started persisting the flag,
      // so subsequent uploads skip the pre-prompt.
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

      return NextResponse.json({
        listId: created.id,
        status: "uploaded",
        source,
        rowCount: hashedRows.length,
        name: listName,
        audienceId: result.pastCustomersAudienceId,  // legacy field name
        pastCustomersAudienceId: result.pastCustomersAudienceId,
        valueBasedAudienceId: result.valueBasedAudienceId,
        lookalikeAudienceId: result.lookalikeAudienceId,
        lookalikeSource: result.lookalikeSource,
        numReceived: result.numReceived,
        numInvalid: result.numInvalid,
      });
    } catch (err) {
      console.error("[customer-lists POST] Meta upload error:", err);
      await supabase
        .from("customer_lists")
        .update({ status: "pending_meta", updated_at: new Date().toISOString() })
        .eq("id", created.id);

      // Meta requires one-time acceptance of Custom Audience TOS per ad
      // account. Surface a dedicated affordance so the user can click through.
      if (err?.subcode === 1870090) {
        // Revert the persistent flag — the user may have accepted previously
        // but Meta no longer recognizes it (re-acceptance required, ad account
        // changed, etc.). Forces the modal to re-prompt on next attempt.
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
            listId: created.id,
            status: "pending_meta",
            code: "meta_tos_not_accepted",
            tosUrl,
            error: "Meta requires you to accept the Custom Audience Terms before uploading a customer list. Click the link to accept, then retry.",
          },
          { status: 403 }
        );
      }

      return NextResponse.json(
        { listId: created.id, status: "failed", error: err?.message || "Meta upload failed" },
        { status: 500 }
      );
    }
  } catch (err) {
    console.error("[customer-lists POST] error:", err);
    return NextResponse.json({ error: err?.message || "Failed to create list" }, { status: 500 });
  }
}
