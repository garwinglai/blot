"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";

function LoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-paper">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Completing connection...</p>
      </div>
    </div>
  );
}

/**
 * OAuth Callback Page for Popup Flow
 * 
 * This page runs in the popup window after OAuth completes.
 * It sends the result to the parent window and closes itself.
 */
export default function OAuthCallbackPage() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <OAuthCallbackContent />
    </Suspense>
  );
}

function OAuthCallbackContent() {
  const searchParams = useSearchParams();

  useEffect(() => {
    const integration = searchParams.get("integration");
    const status = searchParams.get("status");
    const error = searchParams.get("error");
    const message = searchParams.get("message");

    // Build the result object
    const result = {
      type: "oauth_callback",
      integration,
      status,
      error,
      message,
      success: !error && status !== "error",
    };

    // Send message to parent window
    if (window.opener) {
      window.opener.postMessage(result, window.location.origin);
      // Close popup after a short delay to ensure message is sent
      setTimeout(() => window.close(), 300);
    } else {
      // Fallback: if not in popup, redirect to settings
      const redirectUrl = error
        ? `/settings?error=${error}&message=${message || ""}`
        : `/settings?integration=${integration}&status=${status}`;
      window.location.href = redirectUrl;
    }
  }, [searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-paper">
      <div className="text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Completing connection...</p>
      </div>
    </div>
  );
}
