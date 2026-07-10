"use client";

import { useRef, useState, useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { BellIcon, Cog6ToothIcon } from "@heroicons/react/24/outline";
import { useNotifications, useClickOutside } from "@/hooks";
import NotificationItem from "./NotificationItem";
import CriticalModal from "./CriticalModal";

export default function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [criticalNotif, setCriticalNotif] = useState(null);
  const ref = useRef(null);
  const scrollRef = useRef(null);
  const [showScrollFade, setShowScrollFade] = useState(false);
  const router = useRouter();
  const { notifications, unreadCount, isLoading, deleteNotification, resolveNotification, chatFromNotification, clearAll } = useNotifications();

  useClickOutside(ref, () => setOpen(false));

  // Unread on top, read grouped underneath — the badge tracks the unread group.
  const unread = notifications.filter((n) => !n.is_read);
  const read = notifications.filter((n) => n.is_read);

  // Show a bottom fade only while there's more list below the fold — a clear
  // "there's more, scroll down" cue that hides once you reach the bottom.
  const updateScrollFade = useCallback(() => {
    const el = scrollRef.current;
    setShowScrollFade(!!el && el.scrollHeight - el.scrollTop - el.clientHeight > 4);
  }, []);
  useEffect(() => {
    if (open) updateScrollFade();
  }, [open, notifications.length, updateScrollFade]);

  const handleChat = useCallback(async (notification) => {
    setOpen(false);
    setCriticalNotif(null);
    const result = await chatFromNotification(notification);
    if (result) router.push(result.url);
  }, [chatFromNotification, router]);

  // Mark as done = clear it from the list (the issue is handled). Critical ones
  // route through a confirm modal first so an account/ad alert never vanishes on
  // a stray click; the modal resolves them.
  const handleMarkDone = useCallback(async (notification) => {
    if (notification.is_critical) {
      setCriticalNotif(notification);
      setOpen(false);
      return;
    }
    await deleteNotification(notification.id);
  }, [deleteNotification]);

  const handleResolve = useCallback(async () => {
    if (!criticalNotif) return;
    await resolveNotification(criticalNotif.id);
    setCriticalNotif(null);
  }, [criticalNotif, resolveNotification]);

  const handleOpenSettings = useCallback(() => {
    setOpen(false);
    router.push("/settings?tab=notifications");
  }, [router]);

  const badge = unreadCount > 0 ? (unreadCount > 9 ? "9+" : String(unreadCount)) : null;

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
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 bg-paper border border-slate/20 rounded-xl shadow-lg max-h-[570px] flex flex-col z-50 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-slate/10 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenSettings}
                aria-label="Notification settings"
                className="-ml-1 p-0.5 rounded text-slate/40 hover:text-ink/70 hover:bg-slate/10 transition-colors cursor-pointer"
              >
                <Cog6ToothIcon className="w-4 h-4" />
              </button>
              <span className="text-[11px] font-semibold uppercase tracking-wide text-slate/50">Notifications</span>
            </div>
            {notifications.length > 0 && (
              <button
                onClick={clearAll}
                className="text-[11px] text-slate/50 hover:text-ink/70 transition-colors cursor-pointer"
              >
                Clear all
              </button>
            )}
          </div>
          <div
            ref={scrollRef}
            onScroll={updateScrollFade}
            className="overflow-y-auto flex-1 [scrollbar-width:thin]"
          >
            {isLoading ? (
              <div className="p-4 text-center text-sm text-slate">Loading...</div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-center">
                <p className="text-sm font-medium text-ink/80">All caught up</p>
                <p className="text-xs text-slate/60 mt-1">Blot checks daily at 6am</p>
              </div>
            ) : (
              <>
                {unread.map((n) => (
                  <NotificationItem key={n.id} notification={n} onChat={handleChat} onMarkDone={handleMarkDone} />
                ))}
                {read.length > 0 && (
                  <div className="px-4 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wide text-slate/40">
                    Read
                  </div>
                )}
                {read.map((n) => (
                  <NotificationItem key={n.id} notification={n} onChat={handleChat} onMarkDone={handleMarkDone} isRead />
                ))}
              </>
            )}
          </div>
          {showScrollFade && (
            <div className="pointer-events-none absolute bottom-0 left-0 right-0 h-10 bg-gradient-to-t from-paper via-paper/80 to-transparent" />
          )}
        </div>
      )}

      <CriticalModal
        notification={criticalNotif}
        onChat={handleChat}
        onResolve={handleResolve}
        onClose={() => setCriticalNotif(null)}
      />
    </div>
  );
}
