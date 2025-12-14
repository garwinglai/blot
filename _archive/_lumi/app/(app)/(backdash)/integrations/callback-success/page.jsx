"use client";

import { useEffect, useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";

function CallbackContent() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState('processing');

  useEffect(() => {
    const platform = searchParams.get('platform');
    const error = searchParams.get('error');

    if (error) {
      window.opener?.postMessage(
        { type: 'oauth-callback', success: false, platform, error },
        window.location.origin
      );
      setStatus('error');
      setTimeout(() => window.close(), 2000);
    } else if (platform) {
      window.opener?.postMessage(
        { type: 'oauth-callback', success: true, platform },
        window.location.origin
      );
      setStatus('success');
      setTimeout(() => window.close(), 1000);
    }
  }, [searchParams]);

  return (
    <div className="h-screen flex items-center justify-center bg-white">
      {status === 'processing' && (
        <div className="text-center">
          <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-blue-600 mx-auto mb-6"></div>
          <h2 className="text-2xl font-semibold text-gray-900">
            Connecting...
          </h2>
        </div>
      )}

      {status === 'success' && (
        <div className="text-center">
          <div className="w-20 h-20 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-6 animate-bounce">
            <svg className="w-12 h-12 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            Connected!
          </h2>
          <p className="text-gray-500 text-sm">Closing...</p>
        </div>
      )}

      {status === 'error' && (
        <div className="text-center">
          <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-12 h-12 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h2 className="text-2xl font-bold text-gray-900 mb-2">
            Connection Failed
          </h2>
          <p className="text-gray-500 text-sm">Please try again...</p>
        </div>
      )}
    </div>
  );
}

export default function CallbackSuccessPage() {
  return (
    <Suspense fallback={
      <div className="h-screen flex items-center justify-center bg-white">
        <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-blue-600"></div>
      </div>
    }>
      <CallbackContent />
    </Suspense>
  );
}

