"use client";

import { useState, useEffect } from "react";
import { createClient } from "../utils/supabase/client";
import { useAuthRedirect } from "../hooks/useAuthRedirect";

export default function Home() {
  const [data, setData] = useState([]);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Redirect authenticated users to dashboard
  const { isReady, isAuthenticated } = useAuthRedirect("/dashboard");

  console.log(data);

  useEffect(() => {
    async function fetchData() {
      try {
        const supabase = createClient();

        // Check if user is logged in
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
        setUser(currentUser);

        const { data: tableData, error: fetchError } = await supabase
          .from("test")
          .select("*");

        console.log("tableData", tableData);

        if (fetchError) {
          setError(fetchError.message);
        } else {
          setData(tableData || []);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    fetchData();
  }, []);

  if (loading || !isReady) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Loading...</div>
      </div>
    );
  }

  // If user is authenticated, they will be redirected by useAuthRedirect
  // This return should not be reached for authenticated users
  if (isAuthenticated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-lg">Redirecting to dashboard...</div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-red-500">Error: {error}</div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Main Content */}
      <div className="max-w-7xl mx-auto p-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold mb-2">
            {user ? "Welcome back to Lumi" : "Welcome to Lumi"}
          </h1>
          {user ? (
            <p className="text-gray-600">
              Welcome back, <strong>{user.email}</strong>! Ready to supercharge
              your marketing?
            </p>
          ) : (
            <p className="text-gray-600 text-lg">
              The AI marketing assistant that turns one prompt into complete ad
              campaigns and social media strategies.
            </p>
          )}
        </div>

        {user ? (
          data.length === 0 ? (
            <div className="bg-white rounded-lg shadow-sm p-8 text-center">
              <p className="text-gray-500">No data found in Test Table</p>
            </div>
          ) : (
            <div className="bg-white rounded-lg shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      {Object.keys(data[0] || {}).map((key) => (
                        <th
                          key={key}
                          className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                        >
                          {key}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {data.map((row, index) => (
                      <tr key={index} className="hover:bg-gray-50">
                        {Object.values(row).map((value, cellIndex) => (
                          <td
                            key={cellIndex}
                            className="px-6 py-4 whitespace-nowrap text-sm text-gray-900"
                          >
                            {String(value)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )
        ) : (
          <div className="bg-white rounded-lg shadow-sm p-12 text-center">
            <div className="max-w-md mx-auto">
              <h2 className="text-2xl font-bold text-gray-900 mb-4">
                One Prompt. Marketing Automated.
              </h2>
              <p className="text-gray-600 mb-8">
                Describe your campaign idea in one sentence, and we&apos;ll
                create your Facebook ads, Instagram posts, TikTok content, and
                email sequences - all on autopilot.
              </p>
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <a
                  href="/sign-up"
                  className="bg-blue-600 text-white px-6 py-3 rounded-md text-sm font-medium hover:bg-blue-700 transition-colors"
                >
                  Start Your Marketing Autopilot
                </a>
                <a
                  href="/sign-in"
                  className="border border-gray-300 text-gray-700 px-6 py-3 rounded-md text-sm font-medium hover:bg-gray-50 transition-colors"
                >
                  Sign In
                </a>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
