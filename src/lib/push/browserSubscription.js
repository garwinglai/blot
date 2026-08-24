/**
 * The browser half of admin push: subscribe this device, or undo it.
 *
 * Split out of the hook so the hook is only a state machine. These two do the
 * ordering that actually matters and nothing else.
 */
import { urlBase64ToUint8Array } from "@/lib/utils/urlBase64";

const SUBSCRIBE_URL = "/api/admin/push/subscribe";

async function post(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    const { error } = await res.json().catch(() => ({}));
    throw new Error(error || "Request failed.");
  }
  return res;
}

/**
 * Ask for permission, subscribe, and persist the endpoint.
 * @returns {Promise<"granted"|"denied"|"default">} the permission that was given
 */
export async function subscribeThisDevice(vapidPublicKey) {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission;

  const reg = await navigator.serviceWorker.ready;
  const subscription = await reg.pushManager.subscribe({
    // Required by Chrome: a subscription that could receive a push without
    // showing one is refused. Suits us — every push here is visible.
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
  });

  await post(SUBSCRIBE_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ subscription }),
  });
  return "granted";
}

/** Forget this device, server first. */
export async function unsubscribeThisDevice() {
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.getSubscription();
  if (!sub) return;

  // Server BEFORE the local unsubscribe. Once the subscription object is gone
  // we no longer know the endpoint, and the row would sit orphaned until its
  // next send returned 410.
  await post(SUBSCRIBE_URL, {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ endpoint: sub.endpoint }),
  });
  await sub.unsubscribe();
}

/** Fire a test push at every registered admin device. */
export async function sendTestPush() {
  await post("/api/admin/push/test", { method: "POST" });
}
