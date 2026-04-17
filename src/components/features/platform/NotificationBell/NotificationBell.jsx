"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import { BellIcon } from "@heroicons/react/24/outline";
import { useNotifications, useClickOutside } from "@/hooks";
import { Modal } from "@/components/ui";
import NotificationItem from "./NotificationItem";

const META_EXPIRED_TITLE = "Meta connection expired";

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [isPulsing, setIsPulsing] = useState(false);
  const [reconnectOpen, setReconnectOpen] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const ref = useRef(null);
  const { notifications, unreadCount, isLoading, markAsRead, clearAll, mutate } = useNotifications();

  useClickOutside(ref, () => setOpen(false));

  // Pulse for 8 seconds when new unread notifications arrive
  useEffect(() => {
    if (unreadCount > 0) {
      setIsPulsing(true);
      const timer = setTimeout(() => setIsPulsing(false), 8000);
      return () => clearTimeout(timer);
    }
    setIsPulsing(false);
  }, [unreadCount > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const deleteNotification = useCallback((id) => {
    fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ notificationIds: [id] }),
    }).then(() => mutate());
  }, [mutate]);

  const handleItemClick = useCallback((notification) => {
    // Meta expired notifications open reconnect modal instead of navigating
    if (notification.title === META_EXPIRED_TITLE) {
      setOpen(false);
      setReconnectOpen(true);
      deleteNotification(notification.id);
      return;
    }
    // Read-only notifications (diagnosis, checkpoint, meta_webhook): delete on click
    // Action notifications: keep until action is complete
    const readOnlyTypes = ["diagnosis", "checkpoint", "meta_webhook"];
    if (readOnlyTypes.includes(notification.type)) {
      deleteNotification(notification.id);
    } else if (!notification.is_read) {
      markAsRead([notification.id]);
    }
    setOpen(false);
  }, [markAsRead, mutate, deleteNotification]);

  const handleReconnect = async () => {
    setReconnecting(true);
    try {
      const res = await fetch("/api/integrations/meta/connect", { method: "POST" });
      if (!res.ok) throw new Error("Failed to connect");
      const { authUrl } = await res.json();
      // Open in popup — callback page handles postMessage + close
      const w = 600, h = 700;
      const left = window.screenX + (window.outerWidth - w) / 2;
      const top = window.screenY + (window.outerHeight - h) / 2;
      const popup = window.open(authUrl, "meta_oauth", `width=${w},height=${h},left=${left},top=${top}`);

      // Listen for callback result
      const onMessage = (e) => {
        if (e.origin !== window.location.origin || e.data?.type !== "oauth_callback") return;
        window.removeEventListener("message", onMessage);
        setReconnecting(false);
        setReconnectOpen(false);
        mutate(); // Refresh notifications
      };
      window.addEventListener("message", onMessage);

      // Fallback: poll localStorage if postMessage doesn't fire
      const poll = setInterval(() => {
        try {
          const raw = localStorage.getItem("oauth_callback_result");
          if (!raw) return;
          const result = JSON.parse(raw);
          if (Date.now() - result.timestamp < 5000) {
            clearInterval(poll);
            localStorage.removeItem("oauth_callback_result");
            window.removeEventListener("message", onMessage);
            setReconnecting(false);
            setReconnectOpen(false);
            mutate();
          }
        } catch { /* ignore */ }
      }, 500);

      // Cleanup after 2 minutes
      setTimeout(() => { clearInterval(poll); window.removeEventListener("message", onMessage); }, 120000);
    } catch {
      setReconnecting(false);
    }
  };

  const handleClearAll = async () => {
    await clearAll();
    setOpen(false);
  };

  const badge = unreadCount > 0 ? (unreadCount > 9 ? "9+" : String(unreadCount)) : null;

  // Split into new (unread) and pending (read but still showing)
  const newNotifs = notifications.filter((n) => !n.is_read);
  const pendingNotifs = notifications.filter((n) => n.is_read);

  return (
    <div ref={ref} className={`relative ${open ? "z-50" : ""}`}>
      <button
        onClick={() => setOpen((prev) => !prev)}
        className="p-1.5 rounded-lg text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors relative"
        aria-label="Notifications"
      >
        <BellIcon className="w-5 h-5" />
        {badge && (
          <span className="absolute -top-0.5 -right-0.5 bg-plum text-white text-[10px] font-medium min-w-[16px] h-4 rounded-full flex items-center justify-center px-1">
            {badge}
          </span>
        )}
        {isPulsing && (
          <span
            className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 rounded-full bg-plum/50"
            style={{
              animation: "notif-ping 1.5s cubic-bezier(0, 0, 0.2, 1) infinite",
            }}
          />
        )}
      </button>

      <style jsx>{`
        @keyframes notif-ping {
          0% { transform: scale(1); opacity: 0.6; }
          75%, 100% { transform: scale(2.2); opacity: 0; }
        }
      `}</style>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-paper border border-slate/20 rounded-xl shadow-lg max-h-[380px] flex flex-col z-50">
          <div className="overflow-y-auto flex-1">
            {isLoading ? (
              <div className="p-4 text-center text-sm text-slate">Loading...</div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-sm font-medium text-ink/80">All caught up</p>
                <p className="text-xs text-slate/60 mt-1">Blot checks daily at 6am</p>
              </div>
            ) : (
              <>
                {newNotifs.length > 0 && (
                  <>
                    <div className="px-4 pt-3 pb-1.5">
                      <span className="text-[11px] font-medium text-plum uppercase tracking-wide">New</span>
                    </div>
                    {newNotifs.map((n) => (
                      <NotificationItem key={n.id} notification={n} onClick={handleItemClick} onDelete={deleteNotification} />
                    ))}
                  </>
                )}
                {pendingNotifs.length > 0 && (
                  <>
                    {newNotifs.length > 0 && (
                      <div className="px-4 pt-3 pb-1.5 border-t border-slate/10">
                        <span className="text-[11px] font-medium text-slate/50 uppercase tracking-wide">Earlier</span>
                      </div>
                    )}
                    {pendingNotifs.map((n) => (
                      <NotificationItem key={n.id} notification={n} onClick={handleItemClick} onDelete={deleteNotification} />
                    ))}
                  </>
                )}
              </>
            )}
          </div>

          {notifications.length > 0 && (
            <button
              onClick={handleClearAll}
              className="w-full px-4 py-2.5 text-xs text-slate/60 hover:text-plum border-t border-slate/10 transition-colors"
            >
              Clear all
            </button>
          )}
        </div>
      )}

      <Modal isOpen={reconnectOpen} onClose={() => setReconnectOpen(false)} maxWidth="max-w-sm">
        <div className="text-center">
          <p className="text-sm text-ink/80 mb-5">
            Your Meta connection expired. Reconnect to resume campaign syncing.
          </p>
          <button
            onClick={handleReconnect}
            disabled={reconnecting}
            className="w-full py-2.5 bg-plum text-white text-sm font-medium rounded-lg hover:bg-plum/90 transition-colors disabled:opacity-60"
          >
            {reconnecting ? "Connecting..." : "Reconnect Meta"}
          </button>
        </div>
      </Modal>
    </div>
  );
}
