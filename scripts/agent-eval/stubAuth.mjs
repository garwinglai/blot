/** withAuth for chatCompare.mjs, through the admin client. Never in the app. */
import { createClient } from "@supabase/supabase-js";
import { EVAL_USER } from "./evalCommon.mjs";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY);

export async function getAuthUser() {
  // EVAL_AUTH_USER: the campaign's owner while its data is being built, read-only. Else dogfood.
  return { user: { id: process.env.EVAL_AUTH_USER || EVAL_USER }, error: null, supabase: admin };
}
