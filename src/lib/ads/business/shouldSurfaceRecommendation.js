/**
 * Gates proactive recommendation surfacing (scale opportunity, revert, etc.)
 * against two user-controlled signals:
 *
 *   1. Snooze — recent decision_log rows with action_type='dismissed' and a
 *      params.snooze_until timestamp. Scopes: 'entity' (this specific adset/ad)
 *      or 'action_type_all' (all scale/revert recommendations for the user).
 *
 *   2. Unread-dedup — if an unread notification for the same
 *      (action_type, entity) already exists, skip the email and renew the
 *      in-app notification (bump created_at) so it resurfaces at the top.
 *
 * Encodes entity identity in notification.type as
 *   `recommend_<action>:<entity_type>:<entity_id>`
 * so we can dedup without a schema change on notifications.
 */

const SNOOZE_SCAN_LIMIT = 30;

export function buildNotificationType(actionType, entityType, entityId) {
  return `recommend_${actionType}:${entityType}:${entityId}`;
}

/**
 * @param {object} adminClient - Supabase admin client
 * @param {object} params
 * @param {string} params.userId
 * @param {string} params.actionType - "scale" | "revert" | "pause" | etc.
 * @param {string} params.entityType - "campaign" | "adset" | "ad"
 * @param {string} params.entityId - Meta ID
 * @param {string} params.campaignId - Parent Meta campaign ID
 * @returns {Promise<{ shouldNotify: boolean, shouldEmail: boolean, existingNotificationId?: string, suppressReason?: string }>}
 */
export async function shouldSurfaceRecommendation(adminClient, {
  userId, actionType, entityType, entityId, campaignId,
}) {
  if (!userId || !actionType || !entityId) {
    return { shouldNotify: false, shouldEmail: false, suppressReason: "missing_params" };
  }

  // Snooze check: most recent dismissal rows for this user, filter in JS.
  // We scan a bounded set rather than relying on a JSONB index.
  const { data: dismissals } = await adminClient
    .from("decision_log")
    .select("id, params, created_at")
    .eq("user_id", userId)
    .eq("action_type", "dismissed")
    .order("created_at", { ascending: false })
    .limit(SNOOZE_SCAN_LIMIT);

  const now = Date.now();
  const activeSnooze = (dismissals || []).find((d) => {
    const p = d.params || {};
    if (!p.snooze_until) return false;
    const until = Date.parse(p.snooze_until);
    if (!Number.isFinite(until) || until <= now) return false;
    if (p.snoozed_action_type && p.snoozed_action_type !== actionType) return false;
    if (p.scope === "action_type_all") return true;
    if (p.scope === "entity" && p.snoozed_entity_id === entityId) return true;
    return false;
  });

  if (activeSnooze) {
    return { shouldNotify: false, shouldEmail: false, suppressReason: "snoozed" };
  }

  // Unread-dedup: if there's an unread notification for the exact
  // (action, entity) pair, don't email — but still re-surface in-app.
  const notifType = buildNotificationType(actionType, entityType, entityId);
  const { data: unread } = await adminClient
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("type", notifType)
    .eq("is_read", false)
    .order("created_at", { ascending: false })
    .limit(1);

  if (unread && unread.length > 0) {
    return {
      shouldNotify: true,
      shouldEmail: false,
      existingNotificationId: unread[0].id,
      suppressReason: "unread_duplicate",
    };
  }

  return { shouldNotify: true, shouldEmail: true };
}

/**
 * Create a new notification OR renew the unread duplicate (bump created_at).
 * Returns the notification id and whether an email should follow.
 */
export async function renewOrCreateNotification(adminClient, params) {
  const {
    userId, campaignId, conversationId,
    actionType, entityType, entityId,
    title, body,
  } = params;

  const gate = await shouldSurfaceRecommendation(adminClient, {
    userId, actionType, entityType, entityId, campaignId,
  });

  if (!gate.shouldNotify) {
    return { id: null, action: "suppressed", reason: gate.suppressReason, shouldEmail: false };
  }

  if (gate.existingNotificationId) {
    // Renew: bump created_at so feeds ordered DESC resurface this row at top.
    // is_read stays false, read_at stays null, body may be updated with fresh numbers.
    await adminClient
      .from("notifications")
      .update({ created_at: new Date().toISOString(), body })
      .eq("id", gate.existingNotificationId);
    return { id: gate.existingNotificationId, action: "renewed", shouldEmail: false };
  }

  const notifType = buildNotificationType(actionType, entityType, entityId);
  const { data: inserted } = await adminClient
    .from("notifications")
    .insert({
      user_id: userId,
      campaign_id: campaignId,
      conversation_id: conversationId || null,
      title,
      body,
      type: notifType,
    })
    .select("id")
    .single();

  return {
    id: inserted?.id || null,
    action: "created",
    shouldEmail: gate.shouldEmail,
  };
}
