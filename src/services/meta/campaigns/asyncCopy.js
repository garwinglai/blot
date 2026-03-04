/**
 * Async campaign deep-copy via Meta's Graph API `asyncbatch` parameter.
 *
 * The standard `batch` param is synchronous and has a 3-object copy limit.
 * Using `asyncbatch` instead triggers async processing (up to 51 objects).
 * Ref: https://developers.facebook.com/docs/marketing-api/reference/ad-campaign/copies/
 */

import { createMetaClient } from "@/services/integrations/meta";

const META_API_VERSION = "v25.0";
const META_API_BASE = `https://graph.facebook.com/${META_API_VERSION}`;
const POLL_INTERVAL_MS = 3000;
const MAX_POLL_MS = 90000;

/**
 * Deep-copy a campaign asynchronously.
 * @param {string} accessToken
 * @param {string} _adAccountId - unused (kept for interface consistency)
 * @param {string} campaignId
 * @param {Object} [params]
 * @returns {Promise<{ copiedCampaignId: string|null, adObjectIds: Array }>}
 */
export async function asyncCopyCampaign(accessToken, _adAccountId, campaignId, params = {}) {
  const copyBody = new URLSearchParams();
  copyBody.append("deep_copy", "true");
  copyBody.append("status_option", params.statusOption || "PAUSED");
  if (params.renamePrefix != null) copyBody.append("rename_prefix", params.renamePrefix);
  if (params.renameSuffix != null) copyBody.append("rename_suffix", params.renameSuffix);

  const asyncbatch = [
    {
      method: "POST",
      relative_url: `${campaignId}/copies`,
      name: "copy_campaign",
      body: copyBody.toString(),
    },
  ];

  const formData = new FormData();
  formData.append("access_token", accessToken);
  formData.append("asyncbatch", JSON.stringify(asyncbatch));

  const res = await fetch(`${META_API_BASE}/`, { method: "POST", body: formData });
  const data = await res.json();

  if (data.error) {
    console.error("[Meta asyncbatch submit error]:", JSON.stringify(data.error));
    throw new Error(data.error.error_user_msg || data.error.message || "Async copy submit failed");
  }

  console.log("[Meta asyncbatch response]:", JSON.stringify(data));

  // Response shape: { async_sessions: [{ id, name }] }
  const sessionId = data.async_sessions?.[0]?.id;
  if (sessionId) {
    return pollAsyncSession(accessToken, sessionId);
  }

  // Fallback: direct request-set id
  if (data.id) {
    return pollAsyncSession(accessToken, data.id);
  }

  throw new Error("Unexpected asyncbatch response format");
}

/** Poll an AsyncSession until completed, then fetch the result. */
async function pollAsyncSession(accessToken, sessionId) {
  const client = createMetaClient(accessToken);
  const start = Date.now();

  while (Date.now() - start < MAX_POLL_MS) {
    await sleep(POLL_INTERVAL_MS);

    // AsyncSession — query without assuming field names; log to learn shape
    const session = await client.request(`/${sessionId}`);
    console.log("[Meta async session poll]:", JSON.stringify(session));

    // Check known completion indicators
    const status = session.status || session.async_status;
    const pct = session.percent_completion ?? session.async_percent_completion ?? session.completion_rate;
    const completed = status === "COMPLETED" || status === "Job Completed" || pct === 100;
    const failed = status === "FAILED" || status === "Error";

    if (failed) {
      // Fetch detailed error info from the session
      let detail = session.error_message || session.result?.error_message;
      if (!detail) {
        try {
          const full = await client.request(`/${sessionId}`, {
            params: { fields: "id,status,result,exception" },
          });
          console.log("[Meta async session error detail]:", JSON.stringify(full));
          detail = full.exception || full.result?.error_message || JSON.stringify(full);
        } catch (e) {
          console.log("[Meta async session error fetch failed]:", e.message);
        }
      }
      throw new Error(detail || "Async campaign copy failed");
    }

    if (!completed) continue;

    // Try fetching result from the session's result edge
    try {
      const results = await client.request(`/${sessionId}/results`);
      console.log("[Meta async session results]:", JSON.stringify(results));
      const item = results.data?.[0] || results;
      return {
        copiedCampaignId: item.copied_campaign_id || null,
        adObjectIds: item.ad_object_ids || [],
      };
    } catch {
      // results edge may not exist; result might be on the session itself
      return {
        copiedCampaignId: session.result?.copied_campaign_id || null,
        adObjectIds: session.result?.ad_object_ids || [],
      };
    }
  }

  throw new Error("Campaign copy timed out after 90 seconds");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
