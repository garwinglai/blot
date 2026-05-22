/**
 * Pre-launch gate: Funding source configured on the Meta ad account.
 *
 * Meta API: GET /{ad_account_id}?fields=funding_source_details,account_status
 *   - funding_source_details — populated when a payment method is attached
 *   - account_status — 1 = ACTIVE, 2 = DISABLED, 3 = UNSETTLED, etc.
 *     We treat anything other than ACTIVE as a hard gate.
 *
 * Async — requires a live Meta API call. Failure modes:
 *   - 401/403: token issue (handled by caller via handleMetaError)
 *   - network failure: surface as a gate decline rather than crashing the page
 *
 * Doc: https://developers.facebook.com/docs/marketing-api/reference/ad-account/
 */

const META_BILLING_HREF =
  "https://business.facebook.com/billing_hub/payment_methods";

const ACCOUNT_STATUS_ACTIVE = 1;

const ACCOUNT_STATUS_LABEL = {
  1: "Active",
  2: "Disabled",
  3: "Unsettled",
  7: "Pending review",
  8: "Pending settlement",
  9: "In grace period",
  100: "Pending closure",
  101: "Closed",
  201: "Any active",
  202: "Any closed",
};

// Meta Graph API is typically <500ms; 10s is generous headroom that still
// prevents the LaunchReviewView from hanging indefinitely on a slow tail.
const FUNDING_SOURCE_FETCH_TIMEOUT_MS = 10_000;

/**
 * @param {Object} args
 * @param {Object} args.integration - user_integrations row from getMetaIntegration
 * @param {Function} [args.fetchFn] - injectable for tests (default: global fetch)
 * @param {number}   [args.timeoutMs] - override for tests
 * @returns {Promise<gate>}
 */
export async function checkFundingSource({
  integration,
  fetchFn = fetch,
  timeoutMs = FUNDING_SOURCE_FETCH_TIMEOUT_MS,
}) {
  if (!integration?.ad_account_id || !integration?.access_token) {
    return {
      id: "funding_source",
      ok: false,
      severity: "hard",
      title: "Funding source configured",
      detail: "Meta isn't fully connected — billing can't be verified.",
      cta: { label: "Configure billing", href: META_BILLING_HREF },
    };
  }

  const url =
    `https://graph.facebook.com/v22.0/${integration.ad_account_id}` +
    `?fields=funding_source_details,account_status` +
    `&access_token=${encodeURIComponent(integration.access_token)}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetchFn(url, { signal: controller.signal });
  } catch (err) {
    const aborted = err?.name === "AbortError";
    return {
      id: "funding_source",
      ok: false,
      severity: "hard",
      title: "Funding source configured",
      detail: aborted
        ? `Meta billing check timed out after ${timeoutMs}ms.`
        : `Couldn't verify billing with Meta (${err?.message || "network error"}).`,
      cta: { label: "Open Meta Billing", href: META_BILLING_HREF },
    };
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok) {
    let body = null;
    try { body = await res.json(); } catch { /* ignore */ }
    return {
      id: "funding_source",
      ok: false,
      severity: "hard",
      title: "Funding source configured",
      detail: `Meta returned ${res.status}: ${body?.error?.message || "unable to verify billing"}.`,
      cta: { label: "Open Meta Billing", href: META_BILLING_HREF },
    };
  }

  let data;
  try {
    data = await res.json();
  } catch (err) {
    return {
      id: "funding_source",
      ok: false,
      severity: "hard",
      title: "Funding source configured",
      detail: `Couldn't parse Meta billing response (${err?.message || "invalid JSON"}).`,
      cta: { label: "Open Meta Billing", href: META_BILLING_HREF },
    };
  }
  const status = data?.account_status;
  const funding = data?.funding_source_details;

  // Account isn't active — block launch with a precise reason.
  if (status !== ACCOUNT_STATUS_ACTIVE) {
    const statusLabel = ACCOUNT_STATUS_LABEL[status] || `code ${status}`;
    return {
      id: "funding_source",
      ok: false,
      severity: "hard",
      title: "Funding source configured",
      detail: `Ad account status: ${statusLabel}. Launch is blocked until the account is active.`,
      cta: { label: "Open Meta Billing", href: META_BILLING_HREF },
    };
  }

  // No funding source details — no payment method attached.
  if (!funding || (!funding.id && !funding.display_string)) {
    return {
      id: "funding_source",
      ok: false,
      severity: "hard",
      title: "Funding source configured",
      detail: "No payment method on your Meta ad account. Add one before launching.",
      cta: { label: "Open Meta Billing", href: META_BILLING_HREF },
    };
  }

  return {
    id: "funding_source",
    ok: true,
    severity: "hard",
    title: "Funding source configured",
    detail: funding.display_string || "Payment method attached",
    cta: null,
  };
}

// Exported for tests
export const __test__ = { ACCOUNT_STATUS_LABEL };
