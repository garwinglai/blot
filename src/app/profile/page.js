import { requireAuth } from "../../lib/auth";
import { createClient } from "../../utils/supabase/server";
import Link from "next/link";

export default async function Profile() {
  // This will automatically redirect to sign-in if user is not authenticated
  const user = await requireAuth();
  
  // Get user metadata
  const supabase = await createClient();
  const { data: { session } } = await supabase.auth.getSession();
  
  return (
    <div className="min-h-screen bg-gray-50 p-8">
      <div className="max-w-2xl mx-auto">
        <div className="bg-white rounded-lg shadow-md p-8">
          <h1 className="text-3xl font-bold mb-6">Profile</h1>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Email
              </label>
              <div className="bg-gray-50 p-3 rounded-md">
                {user.email}
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                User ID
              </label>
              <div className="bg-gray-50 p-3 rounded-md text-xs font-mono">
                {user.id}
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Created At
              </label>
              <div className="bg-gray-50 p-3 rounded-md">
                {new Date(user.created_at).toLocaleDateString()}
              </div>
            </div>
            
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Last Sign In
              </label>
              <div className="bg-gray-50 p-3 rounded-md">
                {user.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString() : "N/A"}
              </div>
            </div>
            
            {user.app_metadata && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Provider
                </label>
                <div className="bg-gray-50 p-3 rounded-md">
                  {user.app_metadata.provider || "email"}
                </div>
              </div>
            )}
          </div>
          
          <div className="mt-8 pt-6 border-t border-gray-200">
            <Link
              href="/dashboard"
              className="text-blue-600 hover:underline"
            >
              ← Back to Dashboard
            </Link>
          </div>
        </div>

        <div className="mt-6 bg-green-50 border border-green-200 rounded-lg p-4">
          <p className="text-sm text-green-800">
            <strong>✅ Server Component:</strong> This page is server-rendered and uses the{" "}
            <code className="bg-green-100 px-2 py-1 rounded">requireAuth()</code> helper for authentication.
            No client-side JavaScript needed!
          </p>
        </div>
      </div>
    </div>
  );
}
