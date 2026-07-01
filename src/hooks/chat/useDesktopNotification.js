"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const ICON = "/logo/primary_white.png";
const PREF_KEY = "blot:desktopNotificationsEnabled";

// User's on/off preference. Device-specific (lives next to the browser
// permission), so it's localStorage, not the email-preferences DB. Defaults
// on — a missing key means "not yet decided," and the OS permission prompt is
// the real gate anyway.
function readEnabled() {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(PREF_KEY) !== "0";
  } catch {
    return true;
  }
}

function writeEnabled(next) {
  try {
    window.localStorage.setItem(PREF_KEY, next ? "1" : "0");
  } catch {}
}

// Turn an assistant message's raw content into a short, plain-text preview.
// Strips the markdown Blot replies in so the OS notification reads cleanly.
function toPreview(content) {
  if (typeof content !== "string" || !content.trim()) return "";
  const plain = content
    .replace(/```[\s\S]*?```/g, " ")     // code fences
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ") // images
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1") // links → text
    .replace(/[#*_>`~|-]/g, " ")          // markdown punctuation
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= 140) return plain;
  return plain.slice(0, 137).trimEnd() + "…";
}

/**
 * Desktop notifications for finished Blot replies.
 *
 * Fires an OS notification when an assistant turn completes AND the user isn't
 * looking at the page (tab hidden, window minimized, or another app focused).
 * If the chat is visible there's nothing to notify — they already see it.
 *
 * Listens for the `blot:assistant-response-done` event that useChat dispatches
 * on stream completion (same decoupled-event pattern as blot:chat-turn-complete).
 * Permission is requested via `ensurePermission`, which the caller wires to a
 * real user gesture (sending a message) — browsers reject requestPermission
 * calls that aren't gesture-initiated.
 *
 * The firing listener reads the on/off preference straight from localStorage at
 * fire time, so the Settings toggle takes effect immediately without any
 * cross-instance React state syncing.
 */
export function useDesktopNotification() {
  const supported =
    typeof window !== "undefined" && "Notification" in window;
  const [permission, setPermission] = useState(
    supported ? Notification.permission : "unsupported"
  );
  const [enabled, setEnabledState] = useState(readEnabled);
  // Avoid prompting more than once per session even across re-renders.
  const requestedRef = useRef(false);

  const ensurePermission = useCallback(() => {
    if (!supported) return;
    if (Notification.permission !== "default") return; // granted or denied — done
    if (requestedRef.current) return;
    requestedRef.current = true;
    Notification.requestPermission()
      .then((p) => setPermission(p))
      .catch(() => {});
  }, [supported]);

  // Settings toggle entry point. Turning on persists the preference and, if the
  // browser hasn't decided yet, fires the permission prompt (this runs inside
  // the click gesture, so the browser accepts the request).
  const setEnabled = useCallback(
    (next) => {
      writeEnabled(next);
      setEnabledState(next);
      if (next && supported && Notification.permission === "default") {
        requestedRef.current = true;
        Notification.requestPermission()
          .then((p) => setPermission(p))
          .catch(() => {});
      }
    },
    [supported]
  );

  useEffect(() => {
    if (!supported) return;

    function onResponseDone(e) {
      if (!readEnabled()) return; // user turned it off in Settings
      if (Notification.permission !== "granted") return;
      // The whole point: only notify when they can't see the reply.
      if (typeof document !== "undefined" && document.visibilityState === "visible") return;

      const message = e?.detail?.message;
      if (!message || message.role !== "assistant") return;

      const body = toPreview(message.content) || "Tap to see the reply.";
      try {
        const n = new Notification("Blot replied", {
          body,
          icon: ICON,
          // Collapse repeat replies in the same conversation into one notification
          // instead of stacking — the latest reply is what matters.
          tag: e?.detail?.conversationId
            ? `blot-reply-${e.detail.conversationId}`
            : "blot-reply",
          renotify: true,
        });
        n.onclick = () => {
          try {
            window.focus();
            n.close();
          } catch {}
        };
      } catch {
        // Notification construction can throw on some platforms — never let it
        // break the chat turn.
      }
    }

    window.addEventListener("blot:assistant-response-done", onResponseDone);
    return () =>
      window.removeEventListener("blot:assistant-response-done", onResponseDone);
  }, [supported]);

  return { permission, ensurePermission, supported, enabled, setEnabled };
}
