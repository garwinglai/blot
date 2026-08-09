/**
 * Who counts as an admin. One definition, used by both the /admin page shell
 * and the admin API routes — a page gate and a route gate that can drift apart
 * is how an admin-only mutation ends up callable by anyone who knows the URL.
 */

import { createClient } from "@/services/database/server";
import { isAdminEmail } from "./isAdminEmail";

export { isAdminEmail };

/**
 * Resolve the caller and confirm they're an admin. For API routes.
 * Returns `{ user }` on success, `{ error, status }` otherwise. The 404 on a
 * signed-in non-admin is deliberate: it doesn't confirm the route exists.
 */
export async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { user: null, error: "Unauthorized", status: 401 };
  if (!isAdminEmail(user.email)) return { user: null, error: "Not found", status: 404 };

  return { user, error: null, status: 200 };
}
