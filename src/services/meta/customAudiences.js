/**
 * Meta Custom Audiences API — create audiences from customer data and pixel traffic.
 *
 * Used for:
 *   1. Uploading hashed customer lists (email/phone) as Custom Audiences
 *   2. Creating Website Custom Audiences from pixel data (retargeting pool)
 *   3. Checking approximate_count for lookalike/retargeting viability
 *
 * @see Meta: POST /{ad_account_id}/customaudiences — create audience
 * @see Meta: POST /{custom_audience_id}/users — add hashed users
 * @see Meta: GET /{custom_audience_id} — check approximate_count
 * @see Meta: All PII must be SHA256-hashed before upload, lowercase + trimmed
 * @see Meta: Website Custom Audiences use subtype "WEBSITE" with pixel rule
 */

import { createMetaClient } from "@/services/integrations";

// NOTE (2026-05-01): Meta v25 deprecated `subtype` as a write parameter on
// POST /customaudiences (error_subcode 1870053). Server now infers subtype
// from body shape. WEBSITE path was confirmed broken + fixed. CUSTOM (lines
// below) and LOOKALIKE (createLookalike) still pass subtype — unconfirmed
// whether they fail the same way; deprecation is likely uniform across all
// audience types per the error wording. Test customer-list upload and
// lookalike creation in a real Meta account; if they error with 1870053,
// remove `subtype: SUBTYPE` and `subtype: "LOOKALIKE"` from the bodies too.
// Keep this constant for read-side filtering (findExistingWebsiteAudience).
const SUBTYPE = "CUSTOM"; // Customer list type (read-side only after v25)

/**
 * Create an empty Custom Audience container.
 * @returns {{ audienceId: string, name: string }}
 */
export async function createCustomAudience(accessToken, adAccountId, { name, description }) {
  const client = createMetaClient(accessToken);
  const res = await client.request(`/${adAccountId}/customaudiences`, {
    method: "POST",
    body: {
      name,
      description: description || "Customer list uploaded via Blot",
      subtype: SUBTYPE,
      customer_file_source: "USER_PROVIDED_ONLY",
    },
  });
  return { audienceId: res.id, name };
}

/**
 * Upload hashed customer data to an existing Custom Audience.
 * Data must be pre-hashed (SHA256, lowercase, trimmed).
 * @param {string[][]} hashedRows - Array of [hashedEmail, hashedPhone?]
 * @returns {{ numReceived: number, numInvalid: number }}
 */
export async function addUsersToAudience(accessToken, audienceId, hashedRows) {
  const client = createMetaClient(accessToken);

  // Meta requires every row in a single upload to match the declared schema
  // length exactly. Mixing rows with and without a phone in the same batch
  // triggers "(#100) Data is missing or does not match schema". To stay
  // compliant, widen the schema to EMAIL + PHONE if ANY row has a phone, and
  // pad missing phones with "" (Meta's documented way to skip a field).
  const anyPhone = hashedRows.some((r) => Array.isArray(r) && r.length >= 2 && r[1]);
  const schema = anyPhone ? ["EMAIL", "PHONE"] : ["EMAIL"];
  const data = anyPhone
    ? hashedRows.map((r) => [r[0], r[1] || ""])
    : hashedRows.map((r) => [r[0]]);

  const payload = {
    payload: JSON.stringify({ schema, data }),
  };

  const res = await client.request(`/${audienceId}/users`, {
    method: "POST",
    body: payload,
  });

  return {
    numReceived: res.num_received || hashedRows.length,
    numInvalid: res.num_invalid_entries || 0,
  };
}

/**
 * Get audience details including approximate_count.
 *
 * Meta's approximate_count_lower_bound semantics:
 *   - `-1` → matching not done yet (treat as still processing).
 *   - `>= 0` → matching done; lower-bound estimate of audience size.
 *
 * Privacy bucketing: for very small audiences, Meta refuses to disclose the
 * real count and returns a floor value (typically 1000) for BOTH lower and
 * upper bounds. Callers that know the upload size (e.g. row_count of a
 * customer list) can detect this case via `approximateCountIsPrivacyFloor`
 * and treat the value as "unknown — under N matched" rather than as truth.
 *
 * @returns {{ audienceId, name, approximateCount, approximateCountUpper, approximateCountIsPrivacyFloor, deliveryStatus, operationStatus }}
 */
export async function getAudienceDetails(accessToken, audienceId) {
  const client = createMetaClient(accessToken);
  const res = await client.request(`/${audienceId}`, {
    params: { fields: "id,name,approximate_count_lower_bound,approximate_count_upper_bound,delivery_status,operation_status" },
  });
  const lower = res.approximate_count_lower_bound ?? -1;
  const upper = res.approximate_count_upper_bound ?? -1;
  // When lower == upper AND the value is the documented privacy floor (1000),
  // Meta is hiding the real count. Caller decides what to do (cap at upload
  // size, mark approximate, etc.) since only the caller knows the upload size.
  const isPrivacyFloor = lower >= 0 && lower === upper && lower === 1000;
  return {
    audienceId: res.id,
    name: res.name,
    approximateCount: lower,
    approximateCountUpper: upper,
    approximateCountIsPrivacyFloor: isPrivacyFloor,
    deliveryStatus: res.delivery_status?.code || null,
    operationStatus: res.operation_status?.code || null,
  };
}

/**
 * Full pipeline: create audience, upload hashed data, return details.
 * The approximate_count won't be available immediately — caller should
 * poll getAudienceDetails after a delay.
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.adAccountId
 * @param {string} params.name
 * @param {string[][]} params.hashedRows - Pre-hashed customer data
 * @returns {{ audienceId, numReceived, numInvalid }}
 */
export async function createAudienceFromList({ accessToken, adAccountId, name, hashedRows }) {
  const { audienceId } = await createCustomAudience(accessToken, adAccountId, {
    name: `Blot — ${name}`,
  });

  const uploadResult = await addUsersToAudience(accessToken, audienceId, hashedRows);

  return {
    audienceId,
    ...uploadResult,
  };
}

// ── Value-Based Custom Audiences (for Value-Based Lookalikes) ──

/**
 * Add rows with a value (LTV) column to a value-based Custom Audience.
 * Meta schema includes "LTV" in addition to EMAIL / PHONE. Every row must
 * match the schema length exactly (same mixed-shape rule as standard CAs).
 *
 * @param {string} accessToken
 * @param {string} audienceId
 * @param {Array<{email: string, phone?: string, ltv_cents?: number}>} rows - Pre-hashed email/phone, integer-cents LTV
 * @returns {{ numReceived: number, numInvalid: number }}
 */
export async function addValueBasedUsersToAudience(accessToken, audienceId, rows) {
  const client = createMetaClient(accessToken);

  // Only rows with a positive LTV contribute to the value signal. Rows
  // without LTV still get uploaded to the audience membership (they count
  // for exclusion + LAL seeding even without a weight).
  const anyPhone = rows.some((r) => r?.phone);
  const schema = anyPhone
    ? ["EMAIL", "PHONE", "LTV"]
    : ["EMAIL", "LTV"];

  const data = rows.map((r) => {
    // Meta expects LTV as a decimal string (dollars). Convert cents → dollars.
    const ltv = r.ltv_cents > 0 ? (r.ltv_cents / 100).toFixed(2) : "0";
    if (anyPhone) return [r.email, r.phone || "", ltv];
    return [r.email, ltv];
  });

  const payload = {
    payload: JSON.stringify({ schema, data }),
  };

  const res = await client.request(`/${audienceId}/users`, {
    method: "POST",
    body: payload,
  });

  return {
    numReceived: res.num_received || rows.length,
    numInvalid: res.num_invalid_entries || 0,
  };
}

/**
 * Create a value-based Custom Audience + upload rows with LTV values.
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.adAccountId
 * @param {string} params.name
 * @param {Array<{email, phone?, ltv_cents?}>} params.rows — pre-hashed email/phone + plaintext LTV
 * @param {string} params.currency — ISO 4217 code, required by Meta for value-based audiences
 * @returns {{ audienceId, numReceived, numInvalid }}
 */
export async function createValueBasedAudience({
  accessToken,
  adAccountId,
  name,
  rows,
  currency,
}) {
  const client = createMetaClient(accessToken);

  // Meta value-based CAs require customer_value_type/currency on the
  // audience itself, not just per-row. Currency is set once at creation.
  const res = await client.request(`/${adAccountId}/customaudiences`, {
    method: "POST",
    body: {
      name: `Blot — ${name} (Value)`,
      description: "Value-based customer list uploaded via Blot",
      subtype: SUBTYPE,
      customer_file_source: "USER_PROVIDED_ONLY",
      is_value_based: true,
      value_currency_iso_code: currency,
    },
  });
  const audienceId = res.id;

  const uploadResult = await addValueBasedUsersToAudience(accessToken, audienceId, rows);

  return { audienceId, ...uploadResult };
}

// ── Lookalike Audiences ──

/**
 * Create a 1% Lookalike Audience from an existing Custom Audience seed.
 *
 * FACT: source audience needs ≥100 users from one country for Meta to build
 * a LAL; the LAL itself builds asynchronously and may take 5–15 minutes
 * before its approximate_count resolves.
 *
 * @param {Object} params
 * @param {string} params.accessToken
 * @param {string} params.adAccountId
 * @param {string} params.name — human name shown in Ads Manager
 * @param {string} params.sourceAudienceId — Custom Audience to model on
 * @param {string[]} params.countries — ISO country codes. Supports multi-country LALs.
 * @param {number} [params.ratio=0.01] — 0.01..0.20 (1%..20%). Default 1%.
 * @returns {{ audienceId: string }}
 */
export async function createLookalike({
  accessToken,
  adAccountId,
  name,
  sourceAudienceId,
  countries,
  ratio = 0.01,
}) {
  const client = createMetaClient(accessToken);

  // Meta wants lookalike_spec as JSON-encoded string. "country" is an
  // ISO code; for multi-country use "country_list: [codes]" inside
  // location_spec. Keep it simple: when one country, use "country";
  // when multiple, use "country_list".
  const locationSpec = countries.length === 1
    ? { country: countries[0] }
    : { country_list: countries };

  const lookalikeSpec = {
    ...locationSpec,
    ratio,
    type: "similarity", // similarity = tighter match (vs reach = broader)
  };

  const res = await client.request(`/${adAccountId}/customaudiences`, {
    method: "POST",
    body: {
      name: `Blot — ${name} (${Math.round(ratio * 100)}% LAL)`,
      subtype: "LOOKALIKE",
      origin_audience_id: sourceAudienceId,
      lookalike_spec: JSON.stringify(lookalikeSpec),
    },
  });

  return { audienceId: res.id };
}

// ── Website Custom Audiences (Retargeting) ──

/**
 * Create a Website Custom Audience from pixel data.
 * Used to measure retargeting pool size (approximate_count).
 *
 * @param {string} accessToken
 * @param {string} adAccountId
 * @param {Object} params
 * @param {string} params.pixelId - Meta pixel ID
 * @param {number} [params.retentionDays=30] - How many days of visitor data to include
 * @param {string} [params.name] - Audience name
 * @returns {Promise<{ audienceId: string, name: string }>}
 */
export async function createWebsiteCustomAudience(accessToken, adAccountId, { pixelId, retentionDays = 30, name }) {
  const client = createMetaClient(accessToken);
  const audienceName = name || `Blot — Website visitors (${retentionDays}d)`;

  const rule = JSON.stringify({
    inclusions: {
      operator: "or",
      rules: [
        {
          event_sources: [{ id: pixelId, type: "pixel" }],
          retention_seconds: retentionDays * 86400,
        },
      ],
    },
  });

  // Meta Marketing API v25 (2026): `subtype` is no longer accepted as a write
  // parameter on POST /customaudiences. Server returns
  // error_subcode 1870053 ("The parameter 'subtype' is not supported in the
  // current API version") if sent. Subtype is now inferred from body shape —
  // passing `rule` makes this a WEBSITE audience implicitly. The field is
  // still readable via GET (see findExistingWebsiteAudience below).
  const res = await client.request(`/${adAccountId}/customaudiences`, {
    method: "POST",
    body: {
      name: audienceName,
      rule,
      prefill: "true",
    },
  });

  return { audienceId: res.id, name: audienceName };
}

/**
 * Find an existing Website Custom Audience for a pixel, or create one.
 * Checks existing audiences first to avoid duplicates.
 *
 * @returns {Promise<{ audienceId: string, approximateCount: number, isNew: boolean }>}
 */
export async function getOrCreateWebsiteAudience(accessToken, adAccountId, { pixelId, retentionDays = 30 }) {
  const client = createMetaClient(accessToken);

  // Check for existing WCA with this pixel
  try {
    const res = await client.request(`/${adAccountId}/customaudiences`, {
      params: {
        fields: "id,name,approximate_count_lower_bound,subtype,rule",
        filtering: JSON.stringify([{ field: "subtype", operator: "EQUAL", value: "WEBSITE" }]),
        limit: 50,
      },
    });

    const existing = (res.data || []).find((aud) => {
      try {
        const rule = typeof aud.rule === "string" ? JSON.parse(aud.rule) : aud.rule;
        const sources = rule?.inclusions?.rules?.[0]?.event_sources || [];
        return sources.some((s) => s.id === pixelId);
      } catch { return false; }
    });

    if (existing) {
      return {
        audienceId: existing.id,
        approximateCount: existing.approximate_count_lower_bound ?? -1,
        isNew: false,
      };
    }
  } catch (err) {
    console.warn("[WCA] Failed to check existing audiences:", err.message);
  }

  // Create new WCA
  const { audienceId } = await createWebsiteCustomAudience(accessToken, adAccountId, { pixelId, retentionDays });
  const details = await getAudienceDetails(accessToken, audienceId);

  return {
    audienceId,
    approximateCount: details.approximateCount,
    isNew: true,
  };
}
