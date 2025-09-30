import { createClient } from "../utils/supabase/server";
import { redirect } from "next/navigation";

/**
 * Require authentication for a page
 * Redirects to /sign-in if user is not authenticated
 * @returns {Promise<User>} The authenticated user
 */
export async function requireAuth() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  
  if (error || !user) {
    redirect("/sign-in");
  }
  
  return user;
}

/**
 * Get the current user without requiring authentication
 * Returns null if not authenticated
 * @returns {Promise<User|null>} The current user or null
 */
export async function getCurrentUser() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  return user;
}

/**
 * Require specific role(s) for access
 * Redirects to /sign-in if not authenticated
 * Redirects to /unauthorized if user doesn't have required role
 * @param {string|string[]} allowedRoles - Single role or array of allowed roles
 * @returns {Promise<{user: User, profile: Object}>} User and profile data
 */
export async function requireRole(allowedRoles) {
  const user = await requireAuth();
  
  const supabase = await createClient();
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();
  
  if (error || !profile) {
    console.error("Error fetching profile:", error);
    redirect("/sign-in");
  }
  
  // Normalize allowedRoles to array
  const roles = Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles];
  
  if (!roles.includes(profile.role)) {
    redirect("/unauthorized");
  }
  
  return { user, profile };
}

/**
 * Check if user is authenticated (boolean)
 * Does not redirect - useful for conditional rendering
 * @returns {Promise<boolean>} True if authenticated
 */
export async function isAuthenticated() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  
  return !!user;
}

/**
 * Redirect authenticated users away from auth pages
 * Use on sign-in/sign-up pages
 * @param {string} redirectTo - Where to redirect (default: "/")
 */
export async function redirectIfAuthenticated(redirectTo = "/") {
  const user = await getCurrentUser();
  
  if (user) {
    redirect(redirectTo);
  }
}
