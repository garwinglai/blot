"use client";

import { timeAgo } from "@/lib/utils/timeAgo";

const SEVERITY_COLORS = {
  critical: "bg-apricot",
  warning: "bg-apricot",
  meta_webhook: "bg-apricot",
  meta_review_approved: "bg-sage",
  watch: "bg-grape",
  info: "bg-grape",
  diagnosis: "bg-grape",
  action: "bg-plum",
};

export default function NotificationItem({ notification, onChat, onDismiss }) {
  const dotColor = SEVERITY_COLORS[notification.type] || "bg-slate/40";

  const handleDismiss = (e) => {
    e.stopPropagation();
    onDismiss(notification);
  };

  return (
    <button
      type="button"
      onClick={() => onChat(notification)}
      className="group w-full text-left px-4 py-3 border-b border-slate/10 last:border-b-0 hover:bg-slate/5 transition-colors cursor-pointer"
    >
      <div className="flex items-start gap-2.5">
        <span className={`w-2 h-2 rounded-full shrink-0 mt-1.5 ${dotColor}`} />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-ink">{notification.title}</p>
          {notification.body && (
            <p className="text-xs text-slate/60 mt-0.5 line-clamp-2">{notification.body}</p>
          )}
          <p className="text-[11px] text-slate/40 mt-1">{timeAgo(notification.created_at)}</p>
        </div>
        <span
          role="button"
          tabIndex={0}
          onClick={handleDismiss}
          onKeyDown={(e) => e.key === "Enter" && handleDismiss(e)}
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
