"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * OAuth Callback Success Page
 * This page appears in the popup after successful OAuth
 * It sends a message to the parent window and closes
 */
export default function CallbackSuccessPage() {
  const searchParams = useSearchParams();
  const [status, setStatus] = useState('processing');

  useEffect(() => {
    const platform = searchParams.get('platform');
    const error = searchParams.get('error');

    if (error) {
      // Send error message to parent
      window.opener?.postMessage(
        {
          type: 'oauth-callback',
          success: false,
          platform,
          error
        },
        window.location.origin
      );
      setStatus('error');
      
      // Close popup after 2 seconds
      setTimeout(() => {
        window.close();
      }, 2000);
    } else if (platform) {
      // Send success message to parent
      window.opener?.postMessage(
        {
          type: 'oauth-callback',
          success: true,
          platform
        },
        window.location.origin
      );
      setStatus('success');
      
      // Close popup after 1 second
      setTimeout(() => {
        window.close();
      }, 1000);
    }
  }, [searchParams]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-blue-50 to-purple-50">
      <div className="bg-white rounded-xl shadow-lg p-8 max-w-md w-full mx-4">
        {status === 'processing' && (
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <h2 className="text-xl font-semibold text-gray-900 mb-2">
              Processing...
            </h2>
            <p className="text-gray-600">Please wait a moment</p>
          </div>
        )}

        {status === 'success' && (
          <div className="text-center">
            <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-8 h-8 text-green-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900 mb-2">
              Successfully Connected!
            </h2>
            <p className="text-gray-600">This window will close automatically...</p>
          </div>
        )}

        {status === 'error' && (
          <div className="text-center">
            <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-8 h-8 text-red-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-gray-900 mb-2">
              Connection Failed
            </h2>
            <p className="text-gray-600">Please try again...</p>
          </div>
        )}
      </div>
    </div>
  );
}

