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

const SUBTYPE = "CUSTOM"; // Customer list type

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
  const schema = hashedRows[0]?.length > 1 ? ["EMAIL", "PHONE"] : ["EMAIL"];

  const payload = {
    payload: JSON.stringify({
      schema,
      data: hashedRows,
    }),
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
 * approximate_count may be -1 while still processing.
 * @returns {{ audienceId, name, approximateCount, deliveryStatus }}
 */
export async function getAudienceDetails(accessToken, audienceId) {
  const client = createMetaClient(accessToken);
  const res = await client.request(`/${audienceId}`, {
    params: { fields: "id,name,approximate_count_lower_bound,approximate_count_upper_bound,delivery_status,operation_status" },
  });
  // Meta returns approximate_count_lower_bound; use that as our match count
  const approxCount = res.approximate_count_lower_bound ?? -1;
  return {
    audienceId: res.id,
    name: res.name,
    approximateCount: approxCount,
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

  const res = await client.request(`/${adAccountId}/customaudiences`, {
    method: "POST",
    body: {
      name: audienceName,
      subtype: "WEBSITE",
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
