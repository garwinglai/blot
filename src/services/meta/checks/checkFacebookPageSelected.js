/**
 * Pre-launch gate: Facebook page selected.
 *
 * Meta requires a page_id on every ad creative. The page id lives on
 * user_integrations.metadata.page_id (set during the page-picker step of
 * Meta connect). Without it, creative POSTs fail and the user sees a
 * confusing Meta error.
 *
 * Pure given the integration row.
 */

const META_INTEGRATION_HREF = "/settings?tab=integrations";

export function checkFacebookPageSelected(integration) {
  if (!integration) {
    return {
      id: "facebook_page",
      ok: false,
      severity: "hard",
      title: "Facebook page selected",
      detail: "Meta isn't connected yet.",
      cta: { label: "Connect Meta", href: META_INTEGRATION_HREF },
    };
  }

  const pageId = integration?.metadata?.page_id;
  const pageName = integration?.metadata?.page_name;

  if (!pageId) {
    return {
      id: "facebook_page",
      ok: false,
      severity: "hard",
      title: "Facebook page selected",
      detail:
        "Every Meta ad needs a Facebook page. Pick one from your connected business so ads can attribute and run.",
      cta: { label: "Select page", href: META_INTEGRATION_HREF },
    };
  }

  return {
    id: "facebook_page",
    ok: true,
    severity: "hard",
    title: "Facebook page selected",
    detail: pageName ? `Page: ${pageName}` : `Page id: ${pageId}`,
    cta: null,
  };
}
