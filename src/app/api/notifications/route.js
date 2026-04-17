/**
 * Notifications API Route
 * GET    /api/notifications — list user's notifications (smart filtering by type)
 * PATCH  /api/notifications — mark as read, link conversation
 * DELETE /api/notifications — clear all notifications (cron resurfaces important ones)
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

const RESURFACE_MS = 24 * 60 * 60 * 1000; // 24 hours

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Diagnosis notifications: only unread (read ones vanish)
    const diagPromise = supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .eq("type", "diagnosis")
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(20);

    // Action notifications: join with lifecycle_actions to check resolution
    const actionPromise = supabase
      .from("notifications")
      .select("*, lifecycle_actions!action_id!left(status)")
      .eq("user_id", user.id)
      .eq("type", "action")
      .order("created_at", { ascending: false })
      .limit(20);

    // Meta webhook notifications (ad rejection, account restriction, spend cap)
    const webhookPromise = supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .eq("type", "meta_webhook")
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(10);

    const [{ data: diagNotifs, error: e1 }, { data: rawActions, error: e2 }, { data: webhookNotifs, error: e3 }] = await Promise.all([diagPromise, actionPromise, webhookPromise]);

    if (e1 || e2 || e3) {
      console.error("[notifications] Fetch error:", e1 || e2 || e3);
      return NextResponse.json({ error: "Failed to fetch notifications" }, { status: 500 });
    }

    // Keep action notifications that are unlinked (legacy) or whose action is still pending
    const actionNotifs = (rawActions || [])
      .filter((n) => !n.action_id || n.lifecycle_actions?.status === "pending")
      .map(({ lifecycle_actions, ...n }) => n);

    // Merge, sort by created_at desc, cap at 20
    const notifications = [...(diagNotifs || []), ...actionNotifs, ...(webhookNotifs || [])]
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
      .slice(0, 20);

    // Badge count: unread diagnoses + action notifications that are unread OR re-surfaced (read > 24h ago) + webhook alerts
    const resurfaceCutoff = new Date(Date.now() - RESURFACE_MS).toISOString();
    const unreadCount =
      (diagNotifs || []).length +
      actionNotifs.filter((n) => !n.is_read || !n.read_at || n.read_at < resurfaceCutoff).length +
      (webhookNotifs || []).length;

    return NextResponse.json({ notifications, unreadCount });
  } catch (err) {
    console.error("[notifications] GET error:", err);
    return NextResponse.json({ error: "Failed to fetch notifications" }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { notificationIds, markAllRead, conversationId } = await request.json();

    // Mark as read with timestamp
    let query = supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", user.id);

    if (!markAllRead && Array.isArray(notificationIds)) {
      query = query.in("id", notificationIds);
    }

    const { error } = await query;
    if (error) {
      console.error("[notifications] Update error:", error);
      return NextResponse.json({ error: "Failed to update notifications" }, { status: 500 });
    }

    // Link conversation to specific notifications
    if (conversationId && Array.isArray(notificationIds)) {
      await supabase
        .from("notifications")
        .update({ conversation_id: conversationId })
        .eq("user_id", user.id)
        .in("id", notificationIds);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[notifications] PATCH error:", err);
    return NextResponse.json({ error: "Failed to update notifications" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    // Optional body with specific IDs — if omitted, delete all
    let notificationIds;
    try {
      const body = await request.json();
      notificationIds = body.notificationIds;
    } catch { /* no body = delete all */ }

    let query = supabase.from("notifications").delete().eq("user_id", user.id);
    if (Array.isArray(notificationIds) && notificationIds.length > 0) {
      query = query.in("id", notificationIds);
    }

    const { error } = await query;
    if (error) {
      console.error("[notifications] Clear error:", error);
      return NextResponse.json({ error: "Failed to clear notifications" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[notifications] DELETE error:", err);
    return NextResponse.json({ error: "Failed to clear notifications" }, { status: 500 });
  }
}
