/**
 * Should a webhook event cost a Meta call? Most don't.
 *
 * in_process_ad_objects fires for EVERY ad, ad set, campaign and creative in the account that
 * finishes processing, on every launch and edit, including campaigns Blot doesn't manage. One
 * launch is ~25 events. Reading Meta for each would spend the account's rate limit on objects
 * that can't alert anyone. So, using only the event itself and our own database:
 *
 * - creatives never alert (their ad does), so they are dropped before anything else;
 * - an event whose status is known to be fine only matters when it can CLEAR an open alert
 *   on that object;
 * - with_issues_ad_objects is always a problem (and rare), and an unknown or missing status
 *   is read, so a status we didn't expect costs one call, never a miss.
 *
 * The hourly check reads the same statuses anyway, so this only decides how fast, never whether.
 */

const NO_ALERT_LEVELS = new Set(["CREATIVE", "AD_CREATIVE", "ADCREATIVE"]);
const FINE = new Set([
  "ACTIVE", "PAUSED", "CAMPAIGN_PAUSED", "ADSET_PAUSED", "PENDING_REVIEW",
  "PREAPPROVED", "IN_PROCESS", "ARCHIVED", "DELETED",
]);

const norm = (s) => String(s || "").trim().toUpperCase().replace(/[\s-]+/g, "_");

/** A creative event can never alert. Decided from the payload alone, before any lookup. */
export const neverAlerts = (value) => NO_ALERT_LEVELS.has(norm(value?.level));

/** Is there an open alert on this exact object (rejected ad, flagged ad set, stopped campaign)? */
async function hasOpenAlert(admin, userId, objectId) {
  const { data } = await admin.from("notifications").select("id")
    .eq("user_id", userId).eq("type", "alert")
    .eq("metadata->>scope_id", String(objectId)).is("metadata->>cleared_at", null)
    .gte("created_at", new Date(Date.now() - 30 * 86400000).toISOString()).limit(1);
  return (data || []).length > 0;
}

export async function worthReading(admin, userId, field, value, objectId) {
  if (field === "with_issues_ad_objects") return true;
  const status = norm(value?.status_name);
  if (!status || !FINE.has(status)) return true;
  return hasOpenAlert(admin, userId, objectId);
}
