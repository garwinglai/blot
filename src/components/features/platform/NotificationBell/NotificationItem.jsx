"use client";

import { useRouter } from "next/navigation";
import { timeAgo } from "@/lib/utils/timeAgo";

const SEVERITY_COLORS = {
  critical: "bg-red-500",
  warning: "bg-red-500",
  watch: "bg-amber-500",
  info: "bg-emerald-500",
  diagnosis: "bg-amber-500",
  action: "bg-red-500",
};

export default function NotificationItem({ notification, onClick }) {
  const router = useRouter();

  const handleClick = () => {
    onClick?.(notification);
    if (notification.campaign_id) {
      router.push(`/ads/campaign/${notification.campaign_id}`);
    }
  };

  const dotColor = SEVERITY_COLORS[notification.type] || "bg-slate/40";

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`w-full text-left px-4 py-3 border-b border-slate/10 last:border-b-0 hover:bg-slate/5 transition-colors ${!notification.is_read ? "bg-plum/5" : ""}`}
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
