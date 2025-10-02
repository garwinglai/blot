import { createClient } from "../utils/supabase/server";
import { redirect } from "next/navigation";

/**
 * Get the current authenticated user with automatic redirect
 * If no user is found, redirects to sign-in page
 * @returns {Promise<User>} The authenticated user
 */
export async function requireAuth() {
  const supabase = await createClient();
  
  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) {
      console.log("🔍 No authenticated user found, redirecting to sign-in");
      redirect("/sign-in");
    }

    return user;
  } catch (error) {
    console.log("🔍 Auth check failed, redirecting to sign-in:", error.message);
    redirect("/sign-in");
  }
}

/**
 * Get the current authenticated user (legacy function for compatibility)
 * @returns {Promise<User|null>} The authenticated user or null
 */
export async function getCurrentUser() {
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    console.error("Error getting user:", error);
    return null;
  }

  return user;
}

/**
 * Get user with session data
 * Useful when you need both user and session information
 * @returns {Promise<{user: User|null, session: Session|null}>}
 */
export async function getUserWithSession() {
  const supabase = await createClient();
  const {
    data: { user, session },
    error,
  } = await supabase.auth.getUser();

  if (error) {
    console.error("Error getting user session:", error);
    return { user: null, session: null };
  }

  return { user, session };
}

/**
 * Check if user is authenticated
 * @returns {Promise<boolean>} True if user is authenticated
 */
export async function isAuthenticated() {
  const user = await getCurrentUser();
  return user !== null;
}
