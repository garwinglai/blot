"use client";

import { setMetaConnectPhase } from "./connectPhase";

export function startMetaEmbeddedSignup({ onSuccess, onError, onCancel }) {
  if (typeof window === "undefined" || !window.FB) {
    onError?.("Facebook SDK not loaded. Refresh and try again.");
    return;
  }

  const configId = process.env.NEXT_PUBLIC_META_LOGIN_CONFIG_ID;
  if (!configId) {
    onError?.("Meta login is not configured.");
    return;
  }

  // Every caller gets the shared phase for free: the Settings card, the chat's
  // Connect Meta and the reconnect banner all show the same wait. See connectPhase.
  setMetaConnectPhase("window");
  window.FB.login(
    (response) => {
      handleLoginResponse(response, { onSuccess, onError, onCancel });
    },
    {
      config_id: configId,
      response_type: "code",
      override_default_response_type: true,
    }
  );
}

async function handleLoginResponse(response, { onSuccess, onError, onCancel }) {
  /**
   * ⚠️ No code means the window closed before the owner finished, whatever the
   * status says. Someone who already approved Blot comes back `connected` with their
   * old session and no code, and that used to be reported as a failed connection.
   * Real failures come from the code exchange below.
   */
  if (!response?.authResponse?.code) {
    setMetaConnectPhase(null);
    onCancel?.();
    return;
  }

  setMetaConnectPhase("exchange");
  try {
    const res = await fetch("/api/integrations/meta/embedded-signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: response.authResponse.code }),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Connection failed");
    setMetaConnectPhase("done");
    onSuccess?.(result);
  } catch (err) {
    setMetaConnectPhase(null);
    onError?.(err.message || "Connection failed");
  }
}

/**
 * Connect Meta from outside the Integrations panel, and hand the result to it.
 *
 * The panel's useIntegrationActions owns what follows a connect: the default
 * account and pixel dialogs, the cache refresh, the tutorial tick. It polls
 * `oauth_callback_result` in localStorage, the same drop the popup callback page
 * uses, so the result is picked up even when the panel mounts after this returns.
 * A cancel is dropped too, so the panel stops showing its connecting state.
 *
 * ⚠️ Call straight from the click. FB.login opens a window, and browsers refuse
 * one opened after an await. See oauthPopup.js.
 *
 * @param {Function} onFailed Told the reason when the connect failed (not a cancel).
 * @param {Function} onCancelled Told when the owner closed Meta's window without finishing.
 */
export function startMetaConnectHandoff({ onFailed, onCancelled } = {}) {
  const drop = (data) => {
    try {
      localStorage.setItem(
        "oauth_callback_result",
        JSON.stringify({ type: "oauth_callback", integration: "meta", ...data, timestamp: Date.now() }),
      );
    } catch { /* storage off: the tutorial still ticks over on its own poll */ }
  };
  startMetaEmbeddedSignup({
    onSuccess: (result) => drop({ status: "connected", accounts: result?.accounts || null }),
    onError: (message) => {
      drop({ error: "meta_failed", message });
      onFailed?.(message);
    },
    onCancel: () => {
      drop({ error: "meta_denied", message: "user_denied" });
      onCancelled?.();
    },
  });
}
