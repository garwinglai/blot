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

export default function NotificationItem({ notification, onClick, onDelete }) {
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

  const handleDelete = (e) => {
    e.stopPropagation();
    onDelete?.(notification.id);
  };

  const dotColor = SEVERITY_COLORS[notification.type] || "bg-slate/40";

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={navigating}
      className={`group w-full text-left px-4 py-3 border-b border-slate/10 last:border-b-0 hover:bg-slate/5 transition-colors ${!notification.is_read ? "bg-plum/5" : ""} ${navigating ? "opacity-60 pointer-events-none" : ""}`}
    >
      <div className="flex items-start gap-2.5">
        <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${dotColor}`} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-ink">{notification.title}</p>
          {notification.body && (
            <p className="text-xs text-slate/60 mt-0.5">{notification.body}</p>
          )}
          <p className="text-[11px] text-slate/40 mt-1">{timeAgo(notification.created_at)}</p>
        </div>
        <span
          role="button"
          tabIndex={0}
          onClick={handleDelete}
          onKeyDown={(e) => e.key === "Enter" && handleDelete(e)}
          className="shrink-0 mt-0.5 p-1 rounded text-slate/30 hover:text-slate/60 opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
          aria-label="Dismiss notification"
        >
          <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d="M3.5 3.5l7 7M10.5 3.5l-7 7" />
          </svg>
        </span>
      </div>
    </button>
  );
}
