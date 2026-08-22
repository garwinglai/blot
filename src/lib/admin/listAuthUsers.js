/**
 * Every auth user, flattened to the handful of fields the admin tab shows.
 *
 * listUsers pages at 50 by default and silently stops there, which would quietly
 * truncate the tab as soon as we pass 50 accounts. Page until a short page
 * comes back.
 */

const PER_PAGE = 200;
const MAX_PAGES = 50; // 10k accounts, then we need a real query instead of a scan.

export async function listAuthUsers(admin) {
  const out = [];

  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: PER_PAGE });
    if (error) break;

    const batch = data?.users || [];
    for (const u of batch) {
      out.push({
        id: u.id,
        email: u.email || null,
        created_at: u.created_at,
        last_sign_in_at: u.last_sign_in_at || null,
        provider: u.app_metadata?.provider || null,
        // Everything linked since, so a second provider isn't hidden behind the first.
        providers: u.app_metadata?.providers || [],
        // Google returns this; it is the only name on file for anyone who
        // signed up before onboarding started asking.
        full_name: u.user_metadata?.full_name || u.user_metadata?.name || null,
      });
    }

    if (batch.length < PER_PAGE) break;
  }

  return out;
}
