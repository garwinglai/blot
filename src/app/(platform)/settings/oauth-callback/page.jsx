import { redirect } from "next/navigation";

/**
 * The OAuth bridge moved to /oauth-callback, outside this route group.
 *
 * ⚠️ IT HAD TO MOVE: (platform)/layout.jsx renders `children` for /design-preview
 * and discards them for every other path, so a page here never runs. The popup
 * showed the home workspace and no integration ever handed its result back.
 *
 * This forwards rather than 404s so an OAuth flow already in the air when the
 * move deployed still lands somewhere that works. Same thin-entry-point idea as
 * settings/page.jsx. Safe to delete once nothing points here.
 */
export default async function LegacyOAuthCallback({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const params = new URLSearchParams();
  for (const key of ["integration", "status", "error", "message"]) {
    const value = Array.isArray(sp[key]) ? sp[key][0] : sp[key];
    if (value) params.set(key, value);
  }
  const query = params.toString();
  redirect(query ? `/oauth-callback?${query}` : "/oauth-callback");
}
