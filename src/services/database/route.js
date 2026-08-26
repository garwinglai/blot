/**
 * A Supabase client bound to an explicit request/response pair.
 *
 * `server.js` writes cookies through `next/headers`, which is right for reads
 * but leaves it ambiguous whether a Set-Cookie survives a handler that returns
 * a redirect. A route that exists to *change whose session this browser holds*
 * cannot be ambiguous about that, so it names the response it writes to.
 *
 * Import: import { createRouteClient } from "@/services/database/route"
 */
import { createServerClient } from "@supabase/ssr";

export function createRouteClient(request, response) {
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );
}
