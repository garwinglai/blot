import { createClient } from "@/services/database/server";

/**
 * Get the authenticated user from the request.
 * For use in API routes (server-side).
 *
 * @returns {{ user: object|null, error: string|null, supabase: object }}
 */
export async function getAuthUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();

  if (error || !user) {
    return { user: null, error: "Unauthorized", supabase };
  }

  return { user, error: null, supabase };
}
