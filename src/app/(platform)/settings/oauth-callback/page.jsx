"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * OAuth Callback Page for Popup Flow
 *
 * This page runs in the popup window after OAuth completes.
 * It sends the result to the parent window and closes itself.
 */
export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={<CallbackUI />}>
      <OAuthCallbackContent />
    </Suspense>
  );
}

function CallbackUI({ showClose }) {
  if (showClose) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper">
        <div className="text-center">
          <p className="text-ink font-medium mb-2">Connection complete</p>
          <p className="text-slate text-sm">You can close this window.</p>
        </div>
      </div>
    );
  }
  return (
    <div className="min-h-screen flex items-center justify-center bg-paper">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Completing connection...</p>
      </div>
    </div>
  );
}

function OAuthCallbackContent() {
  const searchParams = useSearchParams();
  const [showClose, setShowClose] = useState(false);

  useEffect(() => {
    const integration = searchParams.get("integration");
    const status = searchParams.get("status");
    const error = searchParams.get("error");
    const message = searchParams.get("message");

    const result = {
      type: "oauth_callback",
      integration,
      status,
      error,
      message,
      success: !error && status !== "error",
    };

    // Always write to localStorage so parent can poll for it
    try {
      localStorage.setItem("oauth_callback_result", JSON.stringify({ ...result, timestamp: Date.now() }));
    } catch { /* ignore */ }

    // Also try postMessage if opener is available
    if (window.opener) {
      window.opener.postMessage(result, window.location.origin);
    }

    // Try to close the popup; if it fails, show fallback UI
    setTimeout(() => {
      window.close();
      // If still open after 500ms, show "you can close this window"
      setTimeout(() => setShowClose(true), 500);
    }, 300);
  }, [searchParams]);

  return <CallbackUI showClose={showClose} />;
}
