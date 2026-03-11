/**
 * Supabase admin client using the service_role key.
 * Bypasses RLS — use only for server-side operations (webhooks, background jobs).
 * Import: import { createAdminClient } from "@/services/database/admin"
 */
import { createClient } from "@supabase/supabase-js";

export function createAdminClient() {
  return createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_ADMIN_KEY
  );
}
