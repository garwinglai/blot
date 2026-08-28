"use client";

import ModalShell from "./ModalShell";
import RequirementsList from "./RequirementsList";
import ShopifyConnectFlow from "./ShopifyConnectFlow";

/**
 * Pre-connect modal shown before OAuth starts.
 * Meta path: requirements checklist + confirm button.
 * Shopify path: URL detection flow with custom domain support.
 */
export default function PreConnectModal({ integration, onContinue, onClose, defaultShopUrl }) {
  if (!integration?.preConnectInfo) return null;

  const { title, description, requirements, requiresShopUrl } = integration.preConnectInfo;

  return (
    <ModalShell title={title} onClose={onClose}>
      <p className="text-sm text-slate mb-5">{description}</p>

      {requiresShopUrl ? (
        <ShopifyConnectFlow
          defaultUrl={defaultShopUrl}
          onContinue={onContinue}
          onClose={onClose}
        />
      ) : (
        <>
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
