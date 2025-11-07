import { requireAuth } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";

export default async function Profile() {
  // This will automatically redirect to sign-in if user is not authenticated
  const user = await requireAuth();

  // Get user metadata
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return (
    <div className="p-4 sm:p-6 lg:p-8 w-full pt-16 sm:pt-20 lg:pt-24">
      {/* Header */}
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-bg-dark tracking-tight mb-3">Profile</h1>
        <p className="text-neutral-dark">View your account information.</p>
      </div>

      {/* Profile Information */}
      <div className="max-w-sm">
        <div className="mb-4">
          <h2 className="text-xl font-light text-bg-dark">Account details</h2>
        </div>
        <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-6">
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                Email
              </label>
              <div className="bg-neutral-dark/5 p-3 rounded-xl border border-neutral-dark/10 font-light text-neutral-dark">
                {user.email}
              </div>
            </div>

            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                User ID
              </label>
              <div className="bg-neutral-dark/5 p-3 rounded-xl border border-neutral-dark/10 text-xs font-mono text-neutral-dark">
                {user.id}
              </div>
            </div>

            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                Created At
              </label>
              <div className="bg-neutral-dark/5 p-3 rounded-xl border border-neutral-dark/10 font-light text-neutral-dark">
                {new Date(user.created_at).toLocaleDateString()}
              </div>
            </div>

            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                Last Sign In
              </label>
              <div className="bg-neutral-dark/5 p-3 rounded-xl border border-neutral-dark/10 font-light text-neutral-dark">
                {user.last_sign_in_at
                  ? new Date(user.last_sign_in_at).toLocaleString()
                  : "N/A"}
              </div>
            </div>

            {user.app_metadata && (
              <div>
                <label className="block text-sm font-light text-neutral-dark mb-2">
                  Provider
                </label>
                <div className="bg-neutral-dark/5 p-3 rounded-xl border border-neutral-dark/10 font-light text-neutral-dark">
                  {user.app_metadata.provider || "email"}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
