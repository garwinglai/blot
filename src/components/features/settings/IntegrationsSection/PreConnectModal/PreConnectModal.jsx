"use client";

import ModalShell from "./ModalShell";
import ConnectIntro from "./ConnectIntro";
import ShopifyKeysFlow from "../ShopifyKeysFlow";

/**
 * Pre-connect modal, shown only for integrations that define `preConnectInfo`.
 * Meta has none and connects on the click.
 * Shopify path: the walkthrough that produces a client ID and secret.
 * Any other: a short checklist, then Connect. See ConnectIntro.
 *
 * ⚠️ Shopify does not use OAuth here. OAuth cannot reach a real merchant until
 * the Partner app selects a distribution method, and the only one that serves
 * many stores is Public (App Store review, App Bridge embedding, Shopify
 * billing). Without it the merchant ends at a Shopify error page. See
 * `tokenGrant.js`.
 */
export default function PreConnectModal({
  integration,
  onContinue,
  onConnected,
  onClose,
  defaultShopUrl,
}) {
  if (!integration?.preConnectInfo) return null;

  if (!integration.preConnectInfo.requiresShopUrl) {
    return <ConnectIntro integration={integration} onContinue={onContinue} onClose={onClose} />;
  }

  return (
    // The Shopify walkthrough is two columns, so it needs the wide card and owns
    // its own scrolling.
    <ModalShell title={integration.preConnectInfo.title} onClose={onClose} size="lg" bodyScroll={false}>
      <ShopifyKeysFlow
        // The website we already learned during onboarding. It is almost always
        // their storefront rather than the myshopify address, which the flow
        // resolves on submit — so this is one less thing to type, not a
        // constraint on what they may type.
        defaultShopUrl={defaultShopUrl}
        onConnected={onConnected}
        onClose={onClose}
      />
    </ModalShell>
  );
}
