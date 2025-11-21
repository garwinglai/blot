import { createClient } from "@/utils/supabase/server";
import { redirect } from "next/navigation";

/**
 * Admin Console Layout
 * Protects all admin console routes by:
 * 1. Checking if user is authenticated - redirects to /sign-in if not
 * 2. Checking if user is admin - signs out and redirects to /sign-in if not admin
 * 3. Allows access if user is authenticated and is admin
 */
export default async function AdminConsoleLayout({ children }) {
  const supabase = await createClient();

  // Check authentication
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  // If not authenticated, redirect to user sign-in page
  if (authError || !user) {
    console.log("🔍 [Admin Console] No authenticated user, redirecting to sign-in");
    redirect("/sign-in");
  }

  // Check if user is admin
  const { data: profile, error: profileError } = await supabase
    .from("user_profiles")
    .select("is_admin")
    .eq("user_id", user.id)
    .single();

  // If error fetching profile or user is not admin, sign out and redirect
  if (profileError || !profile?.is_admin) {
    console.log("🚫 [Admin Console] User is not admin, signing out and redirecting");
    
    // Sign out the user
    try {
      await supabase.auth.signOut();
    } catch (signOutError) {
      console.error("Error signing out non-admin user:", signOutError);
    }
    
    // Redirect to user sign-in page
    redirect("/sign-in");
  }

  // User is authenticated and is admin - allow access
  console.log("✅ [Admin Console] Admin access granted");
  
  return <>{children}</>;
}

