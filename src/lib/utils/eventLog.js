/**
 * Application event log — warnings, errors, and notable state changes.
 *
 * Writes to the `event_logs` table via the service-role Supabase client so
 * RLS doesn't block server-side log writes. Fire-and-forget: if the DB
 * insert fails, we fall back to console.error and never let the caller's
 * main operation break on a log failure.
 *
 * Usage:
 *   await logEvent({
 *     level: "warn",
 *     source: "customer-lists",
 *     eventType: "shopify.multi_currency_detected",
 *     message: "Shopify pull found customers in 2 different currencies",
 *     context: { currencies: ["USD", "CAD"], customer_count: 1250 },
 *     userId: user.id,
 *   });
 *
 * Never put raw PII in `context` — use IDs and counts.
 */

import { createAdminClient } from "@/services/database/admin";

const VALID_LEVELS = new Set(["debug", "info", "warn", "error"]);

export async function logEvent({
  level,
  source,
  eventType,
  message,
  context = null,
  userId = null,
}) {
  if (!VALID_LEVELS.has(level)) {
    console.error("[eventLog] invalid level:", level);
    return;
  }
  if (!source || !eventType || !message) {
    console.error("[eventLog] missing required field:", { source, eventType, message });
    return;
  }

  try {
    const supabase = createAdminClient();
    const { error } = await supabase.from("event_logs").insert({
      level,
      source,
      event_type: eventType,
      message,
      context,
      user_id: userId,
    });
    if (error) {
      console.error("[eventLog] insert failed:", error, { source, eventType });
    }
  } catch (err) {
    // Never throw — logging must not break the caller.
    console.error("[eventLog] unexpected error:", err, { source, eventType });
  }
}
