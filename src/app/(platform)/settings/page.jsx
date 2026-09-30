import { redirect } from "next/navigation";

// Settings is now a panel on the single home surface — there is no standalone
// settings page. This route is a thin entry point so external redirects (OAuth
// callbacks, the Stripe billing portal return_url) and old bookmarks still work:
// it forwards them into /home with the right panel open, preserving the tab
// and the integration status params that useIntegrationActions reads.
//
// ⚠️ Every connect route redirects here on failure
// (`/settings?error=canva_connect_failed`) with no tab, so those land on the
// Integrations tab where the status handler can react.
export default async function Settings({ searchParams }) {
  const sp = (await searchParams) ?? {};
  const pick = (k) => (Array.isArray(sp[k]) ? sp[k][0] : sp[k]);

  const params = new URLSearchParams();
  params.set("panel", "settings");

  const isIntegrationReturn = !!(pick("integration") || pick("status") || pick("error"));
  const tab = pick("tab") || (isIntegrationReturn ? "integrations" : null);
  if (tab) params.set("tab", tab);

  // Carry through the params the integrations flow relies on (and any error the
  // callbacks attach), untouched by the panel URL sync.
  for (const k of ["integration", "status", "error", "success"]) {
    const v = pick(k);
    if (v) params.set(k, v);
  }

  redirect(`/home?${params.toString()}`);
}
