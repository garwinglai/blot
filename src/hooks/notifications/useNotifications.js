import { useEffect } from "react";
import useSWR from "swr";
import { createClient } from "@/services/database/client";

const fetcher = (url) => fetch(url).then((r) => r.json());

export function useNotifications() {
  const { data, error, isLoading, mutate } = useSWR("/api/notifications", fetcher, {
    revalidateOnFocus: true,
  });

  // Real-time: revalidate on new notifications + action resolution
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("notifications-realtime")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications" }, () => mutate())
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "lifecycle_actions" }, () => mutate())
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [mutate]);

  const markAsRead = async (notificationIds) => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationIds }),
    });
    mutate();
  };

  const markAllAsRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAllRead: true }),
    });
    mutate();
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
    markAsRead,
    markAllAsRead,
    clearAll,
    mutate,
  };
}
