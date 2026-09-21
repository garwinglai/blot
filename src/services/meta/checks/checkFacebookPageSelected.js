/**
 * Pre-launch gate: Facebook page selected.
 *
 * Meta requires a page_id on every ad creative. The page id lives on
 * user_integrations.metadata.page_id (set during the page-picker step of
 * Meta connect). Without it, creative POSTs fail and the user sees a
 * confusing Meta error.
 *
 * Cascade rule: when Meta isn't usable (no row, expired token, no ad
 * account, no access_token), the meta_account row owns the fix — this gate
 * still surfaces a failing row so the user sees the full pre-launch list,
 * but returns cta:null so the page-picker button doesn't duplicate the
 * Connect Meta action. Same pattern as funding_source and pixel.
 *
 * Pure given the integration row.
 */

function metaIsUsable(integration) {
  if (!integration) return false;
  if (integration?.metadata?.needs_reconnection) return false;
  if (!integration.ad_account_id) return false;
  if (!integration.access_token) return false;
  return true;
}

export function checkFacebookPageSelected(integration, pinnedIdentity = null) {
  // Cascade: Meta isn't usable — defer the action to the meta_account row.
  if (!metaIsUsable(integration)) {
    return {
      id: "facebook_page",
      ok: false,
      severity: "hard",
      title: "Facebook page selected",
      detail: "Connect Meta first so a page can be linked.",
      cta: null,
    };
  }

  // Honor the SAME page push uses: a plan that pins its own Page (Campaign ›
  // Identity) satisfies the gate even if the account has no default selected —
  // push reads plan.identity.page_id || account page, so the gate must too.
  const pinnedPageId = pinnedIdentity?.page_id || null;
  const pageId = pinnedPageId || integration?.metadata?.page_id;
  const pageName = pinnedPageId
    ? pinnedIdentity?.page_name || null
    : integration?.metadata?.page_name;

  if (!pageId) {
    // Page selection only happens inside Meta's embedded-signup popup, so
    // the CTA re-launches that same flow inline (handled by FacebookPageGate
    // via useMetaEmbeddedConnect). The cta.label feeds the button text;
    // cta.onClick is supplied client-side by the gate component.
    return {
      id: "facebook_page",
      ok: false,
      severity: "hard",
      title: "Facebook page selected",
      detail:
        "Every Meta ad needs a Facebook page. Pick one to attribute and run your ads.",
      cta: { label: "Pick a page" },
    };
  }

  return {
    id: "facebook_page",
    ok: true,
    severity: "hard",
    title: "Facebook page selected",
    detail: pageName ? `Page: ${pageName}` : `Page id: ${pageId}`,
    value: pageName || pageId,
    cta: null,
  };
}
