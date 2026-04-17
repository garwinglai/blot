"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { timeAgo } from "@/lib/utils/timeAgo";

const SEVERITY_COLORS = {
  critical: "bg-apricot",
  warning: "bg-apricot",
  meta_webhook: "bg-apricot",
  watch: "bg-grape",
  info: "bg-grape",
  diagnosis: "bg-grape",
  action: "bg-plum",
};

export default function NotificationItem({ notification, onClick }) {
  const router = useRouter();
  const [navigating, setNavigating] = useState(false);

  const handleClick = async () => {
    onClick?.(notification);

    if (!notification.campaign_id || navigating) return;
    setNavigating(true);

    try {
      let conversationId = notification.conversation_id;

      if (!conversationId) {
        // Create a focused conversation scoped to this campaign
        const res = await fetch("/api/conversations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            campaignId: notification.campaign_id,
            notificationContext: notification.title,
            notificationBody: notification.body || "",
          }),
        });

        if (!res.ok) return;
        const { conversation } = await res.json();
        conversationId = conversation.id;

        // Link conversation to this notification for future clicks
        fetch("/api/notifications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            notificationIds: [notification.id],
            conversationId,
          }),
        }).catch(() => {});
      }

      router.push(
        `/home/${conversationId}?panel=campaigns&cid=${notification.campaign_id}`
      );
    } catch (err) {
      console.error("Failed to handle notification click:", err);
    } finally {
      setNavigating(false);
    }
  };

  const dotColor = SEVERITY_COLORS[notification.type] || "bg-slate/40";

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={navigating}
      className={`w-full text-left px-4 py-3 border-b border-slate/10 last:border-b-0 hover:bg-slate/5 transition-colors ${!notification.is_read ? "bg-plum/5" : ""} ${navigating ? "opacity-60 pointer-events-none" : ""}`}
    >
      <div className="flex items-start gap-2.5">
        <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${dotColor}`} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-ink truncate">{notification.title}</p>
          {notification.body && (
            <p className="text-xs text-slate/60 truncate mt-0.5">{notification.body}</p>
          )}
          <p className="text-[11px] text-slate/40 mt-1">{timeAgo(notification.created_at)}</p>
        </div>
      </div>
    </button>
  );
}
