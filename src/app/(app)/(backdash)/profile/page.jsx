import { requireAuth } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import Link from "next/link";

export default async function Profile() {
  // This will automatically redirect to sign-in if user is not authenticated
  const user = await requireAuth();

  // Get user metadata
  const supabase = await createClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  return (
    <div className="p-4 sm:p-6 lg:p-8">
      <div className="max-w-2xl mx-auto w-full">
        <div className="bg-white/60 rounded-2xl border border-neutral-dark/10 p-8">
          <h1 className="text-3xl font-light text-bg-dark tracking-tight mb-8">Profile</h1>

          <div className="space-y-6">
            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                Email
              </label>
              <div className="bg-white/80 p-3 rounded-xl border border-neutral-dark/10 font-light">
                {user.email}
              </div>
            </div>

            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                User ID
              </label>
              <div className="bg-white/80 p-3 rounded-xl border border-neutral-dark/10 text-xs font-mono">
                {user.id}
              </div>
            </div>

            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                Created At
              </label>
              <div className="bg-white/80 p-3 rounded-xl border border-neutral-dark/10 font-light">
                {new Date(user.created_at).toLocaleDateString()}
              </div>
            </div>

            <div>
              <label className="block text-sm font-light text-neutral-dark mb-2">
                Last Sign In
              </label>
              <div className="bg-white/80 p-3 rounded-xl border border-neutral-dark/10 font-light">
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
                <div className="bg-white/80 p-3 rounded-xl border border-neutral-dark/10 font-light">
                  {user.app_metadata.provider || "email"}
                </div>
              </div>
            )}
          </div>

          <div className="mt-8 pt-6 border-t border-neutral-dark/10">
            <Link
              href="/campaigns/create"
              className="text-primary hover:text-primary-light font-light transition-all duration-300"
            >
              ← Back to Campaigns
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
