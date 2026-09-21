import { useEffect } from "react";
import useSWR from "swr";
import { createClient } from "@/services/database/client";

const fetcher = (url) => fetch(url).then((r) => r.json());

export function useNotifications() {
  const { data, error, isLoading, mutate } = useSWR("/api/notifications", fetcher, {
    revalidateOnFocus: true,
  });

  // Real-time: revalidate on new or deleted notifications
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("notifications-realtime")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, () => mutate())
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "notifications" }, () => mutate())
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [mutate]);

  const deleteNotification = async (id) => {
    const res = await fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationIds: [id] }),
    });
    if (!res.ok) {
      const body = await res.json();
      if (body.error === "critical_notification") return { blocked: true };
    }
    mutate();
    return { blocked: false };
  };

  const resolveNotification = async (id) => {
    await fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationIds: [id], resolve: true }),
    });
    mutate();
  };

  /**
   * Grey the row and drop the badge NOW, before any network call, so a click feels
   * instant rather than resolving when whatever it opened finishes loading. The badge
   * counts unread only, so this is the whole update.
   *
   * Its own function because not every notification opens a chat: a scheduled report
   * opens the report itself, and it still has to stop looking unread.
   */
  const markRead = (notification) => {
    if (!notification || notification.is_read) return;
    mutate(
      (cur) =>
        cur
          ? {
              ...cur,
              notifications: (cur.notifications || []).map((n) =>
                n.id === notification.id ? { ...n, is_read: true } : n,
              ),
              unreadCount: Math.max(0, (cur.unreadCount || 0) - 1),
            }
          : cur,
      { revalidate: false },
    );
    // Persist it, so it is still read on the next load. Fire and forget: the
    // optimistic update above is what the person sees either way.
    fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationIds: [notification.id], read: true }),
    }).catch(() => {});
  };

  const chatFromNotification = async (notification) => {
    markRead(notification);

    const res = await fetch("/api/conversations", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        campaignId: notification.campaign_id || undefined,
        notificationType: notification.type,
        notificationTitle: notification.title,
        notificationBody: notification.body || "",
        notificationId: notification.id,
        // The structured "why" behind the alert (trigger_key, observed value,
        // campaign_name) so chat can explain the specific condition, not just
        // the headline. plan_watch carries trigger_key; others carry context.
        notificationMetadata: notification.metadata || null,
      }),
    });
    if (!res.ok) return null;
    const { conversation } = await res.json();

    // Persist the read + link the conversation so a re-click reuses it.
    fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationIds: [notification.id], read: true, conversationId: conversation.id }),
    }).catch(() => {});

    const url = notification.campaign_id
      ? `/home/${conversation.id}?panel=campaigns&cid=${notification.campaign_id}`
      : `/home/${conversation.id}`;
    return { conversationId: conversation.id, url };
  };

  const clearAll = async () => {
    await fetch("/api/notifications", { method: "DELETE" });
    mutate();
  };

  return {
    notifications: data?.notifications || [],
    unreadCount: data?.unreadCount || 0,
    isLoading,
    error,
    deleteNotification,
    resolveNotification,
    chatFromNotification,
    markRead,
    clearAll,
    mutate,
  };
}
