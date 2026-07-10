/**
 * Notifications API Route
 * GET    /api/notifications — list all user notifications
 * PATCH  /api/notifications — mark read (read: true) and/or link a conversation
 * DELETE /api/notifications — mark done / dismiss (critical ones require resolve: true)
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";

export async function GET() {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { data: notifications, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(30);

    if (error) {
      console.error("[notifications] Fetch error:", error);
      return NextResponse.json({ error: "Failed to fetch notifications" }, { status: 500 });
    }

    return NextResponse.json({
      notifications: notifications || [],
      // The bell badge counts UNREAD only — clicking a notification marks it read,
      // so the badge reflects "things I haven't looked at," not total volume.
      unreadCount: (notifications || []).filter((n) => !n.is_read).length,
    });
  } catch (err) {
    console.error("[notifications] GET error:", err);
    return NextResponse.json({ error: "Failed to fetch notifications" }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const { notificationIds, conversationId, read } = await request.json();

    if (Array.isArray(notificationIds) && notificationIds.length > 0) {
      const patch = {};
      // Mark read — clears the badge for these (badge counts unread only).
      if (read) { patch.is_read = true; patch.read_at = new Date().toISOString(); }
      // Link the conversation opened from the notification, so re-clicks reuse it.
      if (conversationId) patch.conversation_id = conversationId;
      if (Object.keys(patch).length > 0) {
        await supabase
          .from("notifications")
          .update(patch)
          .eq("user_id", user.id)
          .in("id", notificationIds);
      }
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

    let notificationIds, resolve;
    try {
      const body = await request.json();
      notificationIds = body.notificationIds;
      resolve = body.resolve;
    } catch { /* no body = delete all */ }

    // Specific IDs
    if (Array.isArray(notificationIds) && notificationIds.length > 0) {
      // If not resolving, block critical notifications
      if (!resolve) {
        const { data: criticals } = await supabase
          .from("notifications")
          .select("id")
          .in("id", notificationIds)
          .eq("is_critical", true);
        if (criticals?.length) {
          return NextResponse.json(
            { error: "critical_notification", ids: criticals.map((c) => c.id) },
            { status: 400 }
          );
        }
      }

      await supabase.from("notifications").delete()
        .eq("user_id", user.id)
        .in("id", notificationIds);
    } else {
      // Bulk delete: skip critical notifications
      await supabase.from("notifications").delete()
        .eq("user_id", user.id)
        .eq("is_critical", false);
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("[notifications] DELETE error:", err);
    return NextResponse.json({ error: "Failed to clear notifications" }, { status: 500 });
  }
}
