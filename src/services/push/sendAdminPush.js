/**
 * Send a Web Push notification to every registered admin device.
 *
 * ⚠️ CALLERS MUST AWAIT THIS, AND IT MUST NEVER THROW.
 *
 * The one real caller is the auth callback, which fires on the signup redirect.
 * On Vercel the function is frozen the moment that redirect is returned, so a
 * fire-and-forget promise here would be killed mid-flight and the notification
 * would simply never arrive — the same failure that lost assistant messages
 * when they were written after the stream closed. Hence: awaited, with a hard
 * socket timeout so a slow push service costs a signup at most PUSH_TIMEOUT_MS,
 * and every error swallowed so it can never break the redirect itself.
 */
import { createAdminClient } from "@/services/database/admin";
import { ensureVapid, webpush } from "./vapid";

const PUSH_TIMEOUT_MS = 4000;

// 404 = endpoint never existed, 410 = the browser revoked it (app uninstalled,
// notifications turned off, profile wiped). Both are permanent: the row is dead
// weight that would otherwise be retried on every future signup forever.
const GONE = new Set([404, 410]);

/**
 * @param {{ title: string, body?: string, url?: string, tag?: string }} notification
 * @returns {Promise<{ sent: number, removed: number }>}
 */
export async function sendAdminPush({ title, body = "", url = "/admin/users", tag }) {
  if (!ensureVapid()) return { sent: 0, removed: 0 };

  const supabase = createAdminClient();
  const { data: subs, error } = await supabase
    .from("admin_push_subscriptions")
    .select("id, endpoint, p256dh, auth");

  if (error || !subs?.length) {
    if (error) console.error("[push] could not load subscriptions:", error.message);
    return { sent: 0, removed: 0 };
  }

  const payload = JSON.stringify({ title, body, url, tag });
  const dead = [];
  let sent = 0;

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload,
          { TTL: 3600, urgency: "high", timeout: PUSH_TIMEOUT_MS }
        );
        sent += 1;
      } catch (err) {
        if (GONE.has(err?.statusCode)) dead.push(sub.id);
        else console.error("[push] send failed:", err?.statusCode, err?.message);
      }
    })
  );

  if (dead.length) {
    await supabase.from("admin_push_subscriptions").delete().in("id", dead);
  }
  if (sent) {
    const live = subs.filter((s) => !dead.includes(s.id)).map((s) => s.id);
    await supabase
      .from("admin_push_subscriptions")
      .update({ last_used_at: new Date().toISOString() })
      .in("id", live);
  }

  return { sent, removed: dead.length };
}
