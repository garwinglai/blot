"use client";

import { useRef, useState } from "react";
import { BellIcon } from "@heroicons/react/24/outline";
import { useNotifications, useClickOutside } from "@/hooks";
import NotificationItem from "./NotificationItem";

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const { notifications, unreadCount, isLoading, markAsRead } = useNotifications();

  useClickOutside(ref, () => setOpen(false));

  const handleItemClick = async (notification) => {
    if (!notification.is_read) {
      await markAsRead([notification.id]);
    }
    setOpen(false);
  };

  const badge = unreadCount > 0 ? (unreadCount > 9 ? "9+" : String(unreadCount)) : null;

  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors relative"
        aria-label="Notifications"
      >
        <BellIcon className="w-5 h-5" />
        {badge && (
          <span className="absolute -top-0.5 -right-0.5 bg-red-500 text-white text-[10px] font-medium min-w-[16px] h-4 rounded-full flex items-center justify-center px-1">
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-paper border border-slate/20 rounded-xl shadow-lg max-h-[320px] overflow-y-auto z-50">
          {isLoading ? (
            <div className="p-4 text-center text-sm text-slate">Loading...</div>
          ) : notifications.length === 0 ? (
            <div className="p-6 text-center">
              <p className="text-sm font-medium text-ink/80">All caught up</p>
              <p className="text-xs text-slate/60 mt-1">Blot checks daily at 6am</p>
            </div>
          ) : (
            notifications.map((n) => (
              <NotificationItem key={n.id} notification={n} onClick={handleItemClick} />
            ))
          )}
        </div>
      )}
    </div>
  );
}
