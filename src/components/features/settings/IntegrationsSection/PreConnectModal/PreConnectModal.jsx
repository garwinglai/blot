"use client";

import ModalShell from "./ModalShell";
import RequirementsList from "./RequirementsList";
import ShopifyKeysFlow from "../ShopifyKeysFlow";

/**
 * Pre-connect modal shown before a connection starts.
 * Meta path: requirements checklist + confirm button.
 * Shopify path: the walkthrough that produces a client ID and secret.
 *
 * ⚠️ SHOPIFY NO LONGER GOES THROUGH OAUTH HERE, AND `ShopifyConnectFlow` IS
 * DELIBERATELY LEFT ON DISK RATHER THAN DELETED. OAuth cannot reach a real
 * merchant until the Partner app selects a distribution method, and the only one
 * that serves many stores is Public — App Store review, App Bridge embedding,
 * and billing App-Store-originated merchants through Shopify instead of Stripe.
 * Sending somebody down that path today ends at a Shopify error page, which is
 * exactly what happened to the first real customer who tried.
 *
 * The moment that distribution question is settled, the old flow is the thing to
 * bring back, and `tokenGrant.js` explains what it is being weighed against.
 */
export default function PreConnectModal({
  integration,
  onContinue,
  onConnected,
  onClose,
  defaultShopUrl,
}) {
  if (!integration?.preConnectInfo) return null;

  const { title, description, requirements, requiresShopUrl } = integration.preConnectInfo;

  return (
    <ModalShell
      title={title}
      onClose={onClose}
      // The Shopify walkthrough is two columns, so it needs the wide card and
      // owns its own scrolling. Every other path stays the narrow default.
      size={requiresShopUrl ? "lg" : "md"}
      bodyScroll={!requiresShopUrl}
    >
      {requiresShopUrl ? (
        <ShopifyKeysFlow
          // The website we already learned during onboarding. It is almost always
          // their storefront rather than the myshopify address, which the flow
          // resolves on submit — so this is one less thing to type, not a
          // constraint on what they may type.
          defaultShopUrl={defaultShopUrl}
          onConnected={onConnected}
          onClose={onClose}
        />
      ) : (
        <>
          <p className="text-sm text-slate mb-5">{description}</p>
          <RequirementsList requirements={requirements} />
          <div className="flex flex-col gap-2">
            <button
              onClick={() => onContinue()}
              className="w-full px-4 py-2.5 bg-plum text-on-plum rounded-lg hover:bg-plum/90 font-medium"
            >
              I have these — Connect {integration.name}
            </button>
            <button onClick={onClose} className="w-full px-4 py-2 text-slate hover:text-ink text-sm">
              I'll set this up first
            </button>
          </div>
        </>
      )}
    </ModalShell>
  );
}
