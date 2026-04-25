"use client";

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
  if (!response?.authResponse?.code) {
    if (response?.status === "unknown" || !response?.authResponse) {
      onCancel?.();
    } else {
      onError?.("Connection cancelled");
    }
    return;
  }

  try {
    const res = await fetch("/api/integrations/meta/embedded-signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code: response.authResponse.code }),
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || "Connection failed");
    onSuccess?.(result);
  } catch (err) {
    onError?.(err.message || "Connection failed");
  }
}
