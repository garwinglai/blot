/**
 * One webhook change, in the shape the handlers read: { field, value } with value.id
 * and value.level.
 *
 * ⚠️ Subscribing to `effective_status` does NOT deliver a change named
 * effective_status. Meta sends it as `field_changed` with
 * { object_id, object_type, changed_fields: ["effective_status"] }, and no new value
 * (Marketing API "Ads webhooks: effective status"). The route only knew the
 * subscribed name, so every such event would have been logged as unhandled and
 * dropped: approvals and review rejections alike. Pure.
 */
export function normalizeChange(change) {
  const field = change?.field;
  const value = change?.value ?? {};
  if (field !== "field_changed") return { field, value };

  const changed = Array.isArray(value.changed_fields) ? value.changed_fields : [];
  if (!changed.includes("effective_status")) return { field, value };
  return {
    field: "effective_status",
    value: { ...value, id: value.object_id, level: value.object_type },
  };
}

/**
 * Whether a change can mean an ad left Meta's review: its status changed, or it
 * finished publishing. Either way the answer is read from Meta, never the payload.
 */
export const mayEndReview = (field) => field === "effective_status" || field === "in_process_ad_objects";
