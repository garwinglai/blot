"use client";

/**
 * Register this browser for admin push, and report honestly which of the five
 * states it is in. The states matter because four of them look identical from
 * the outside — nothing arrives — and the fix for each is different:
 *
 *   unsupported   no service worker / PushManager (old browser, or plain http)
 *   unconfigured  no VAPID public key was built into the page
 *   denied        notifications were blocked; only OS settings can undo it
 *   off           supported and allowed, just not subscribed yet
 *   on            subscribed, endpoint saved
 */
import { useCallback, useEffect, useState } from "react";
import {
  subscribeThisDevice,
  unsubscribeThisDevice,
  sendTestPush,
} from "@/lib/push/browserSubscription";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export function usePushSubscription() {
  const [status, setStatus] = useState("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const supported =
      typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;
    if (!supported) return setStatus("unsupported");
    if (!VAPID_PUBLIC_KEY) return setStatus("unconfigured");
    if (Notification.permission === "denied") return setStatus("denied");

    // Registered on mount, not on click: the worker is then already active when
    // the button is pressed, so the permission prompt can't race its install.
    navigator.serviceWorker
      .register("/sw.js")
      .then((reg) => reg.pushManager.getSubscription())
      .then((sub) => setStatus(sub ? "on" : "off"))
      .catch(() => setStatus("off"));
  }, []);

  /** Wrap an action so a failure always surfaces instead of hanging on `busy`. */
  const run = useCallback(async (fn, fallback) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err.message || fallback);
    } finally {
      setBusy(false);
    }
  }, []);

  const enable = useCallback(
    () =>
      run(async () => {
        const permission = await subscribeThisDevice(VAPID_PUBLIC_KEY);
        setStatus(permission === "granted" ? "on" : permission === "denied" ? "denied" : "off");
      }, "Could not turn notifications on."),
    [run]
  );

  const disable = useCallback(
    () =>
      run(async () => {
        await unsubscribeThisDevice();
        setStatus("off");
      }, "Could not turn notifications off."),
    [run]
  );

  const sendTest = useCallback(() => run(sendTestPush, "Could not send a test."), [run]);

  return { status, busy, error, enable, disable, sendTest };
}
