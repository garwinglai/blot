/**
 * Pre-launch gate: Meta ad account connected.
 *
 * Pure given an integration row (the API route loads it via getMetaIntegration).
 * Returns the gate state in a normalized shape so the UI doesn't need to know
 * the underlying schema.
 *
 * Schema (shared by every check):
 * {
 *   id:          'meta_account' | 'facebook_page' | 'funding_source' | 'placement_coverage' | 'compliance_recap',
 *   ok:          boolean,                    // gate passes
 *   severity:    'hard' | 'soft',            // hard: disables launch; soft: warning only
 *   title:       string,                     // user-visible label
 *   detail:      string,                     // explanation when not ok
 *   cta:         { label, href } | null,     // path forward when not ok
 * }
 */

// A real href, not an openPanel call — this gate is computed server-side and
// rendered as a link. Integrations is its own panel, so point straight at it
// rather than bouncing through the /settings redirect shim.
const META_INTEGRATION_HREF = "/home?panel=integrations";

export function checkMetaAccountConnected(integration, { error = null } = {}) {
  // No integration row at all — user never connected
  if (!integration) {
    return _decline({
      detail: error || "No Meta account connected. Blot needs an ad account to push your campaign.",
    });
  }

  // Token marked needs_reconnection (expired or revoked)
  if (integration?.metadata?.needs_reconnection) {
    return _decline({
      detail: "Your Meta token expired or was revoked. Reconnect to continue.",
      ctaLabel: "Reconnect Meta",
    });
  }

  // No ad_account_id — account never selected
  if (!integration.ad_account_id) {
    return _decline({
      detail: "Meta is connected but no ad account is selected.",
      ctaLabel: "Select ad account",
    });
  }

  // Access token missing — Meta API calls will fail. Treated as not-connected
  // so the cascade in facebook_page/funding_source/pixel stays consistent
  // (those gates suppress their own CTAs when Meta isn't usable).
  if (!integration.access_token) {
    return _decline({
      detail: "Your Meta access token is missing. Reconnect to continue.",
      ctaLabel: "Reconnect Meta",
    });
  }

  const accountName = integration.metadata?.ad_account_name;
  return {
    id: "meta_account",
    ok: true,
    severity: "hard",
    title: "Meta ad account connected",
    detail: accountName
      ? `Connected to ${accountName} (${integration.ad_account_id})`
      : `Connected to ${integration.ad_account_id}`,
    // `value` is the settled row's one-line fact. `detail` stays the sentence a
    // FAILING row needs; a passing row does not need re-reading every visit.
    value: accountName || integration.ad_account_id,
    cta: null,
  };
}

function _decline({ detail, ctaLabel = "Connect Meta account" }) {
  return {
    id: "meta_account",
    ok: false,
    severity: "hard",
    title: "Meta ad account connected",
    detail,
    cta: { label: ctaLabel, href: META_INTEGRATION_HREF },
  };
}
