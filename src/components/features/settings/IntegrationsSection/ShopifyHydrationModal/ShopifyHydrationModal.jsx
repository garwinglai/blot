"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import HydrationProgress from "./HydrationProgress";
import HydrationComplete from "./HydrationComplete";
import ProductSelection from "./ProductSelection";
import IntegrationConnectedContent from "../IntegrationConnectedContent";

export default function ShopifyHydrationModal({ isOpen, onClose, hydration, onGoToAssets }) {
  const { status, progress, error, result, brandConflict, startHydration, resolveBrandConflict } = hydration;
  const [productsSelected, setProductsSelected] = useState(false);
  const [resolved, setResolved] = useState(false);

  // Flow: hydrating → product selection → brand conflict (if any) → success
  const hasConflict = !!brandConflict;
  const showProducts = status === "done" && !productsSelected;
  const showConflict = status === "done" && productsSelected && hasConflict && !resolved;
  const showSuccess = status === "done" && productsSelected && (!hasConflict || resolved);

  const title = showSuccess
    ? "Shopify connected"
    : showConflict
      ? "Shopify import complete"
      : showProducts
        ? "Select products to import"
        : status === "error"
          ? "Import issue"
          : "Importing from Shopify";

  return (
    <Modal isOpen={isOpen} onClose={status === "hydrating" ? undefined : onClose} title={title} maxWidth="max-w-lg">
      {status === "hydrating" && <HydrationProgress progress={progress} />}

      {showProducts && (
        <ProductSelection
          hydrationDone={status === "done"}
          onContinue={() => setProductsSelected(true)}
        />
      )}

      {showConflict && (
        <HydrationComplete
          result={result}
          brandConflict={brandConflict}
          onResolve={resolveBrandConflict}
          onResolved={() => setResolved(true)}
          onGoToAssets={!brandConflict ? () => setResolved(true) : undefined}
        />
      )}

      {showSuccess && (
        <IntegrationConnectedContent
          name="Shopify"
          subtitle="Your products have been imported and are ready to manage."
          buttonLabel="Go to Products"
          onGoToAssets={onGoToAssets}
          onClose={onClose}
        />
      )}

      {status === "error" && (
        <div className="space-y-3">
          <p className="text-sm text-apricot">{error || "Could not import Shopify data."}</p>
          <div className="flex gap-3">
            <button onClick={startHydration} className="px-4 py-2 bg-plum text-white rounded-lg hover:bg-plum/90 text-sm font-medium transition-colors">
              Retry
            </button>
            <button onClick={onClose} className="px-4 py-2 text-slate hover:text-ink text-sm font-medium transition-colors">
              Skip
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
