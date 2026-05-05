"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import HydrationProgress from "./HydrationProgress";
import HydrationComplete from "./HydrationComplete";
import ProductSelection from "./ProductSelection";
import MarginInput from "./MarginInput";
import ShopifyConnectedSuccess from "./ShopifyConnectedSuccess";

export default function ShopifyHydrationModal({
  isOpen,
  onClose,
  hydration,
  onGoToProducts,
  onGoToProjections,
}) {
  const { status, progress, error, result, brandConflict, startHydration, resolveBrandConflict } = hydration;
  const [productsSelected, setProductsSelected] = useState(false);
  const [marginCaptured, setMarginCaptured] = useState(null);
  const [resolved, setResolved] = useState(false);

  // Flow: hydrating → product selection → margin/AOV → brand conflict (if any) → success
  const hasConflict = !!brandConflict;
  const showProducts = status === "done" && !productsSelected;
  const showMargin = status === "done" && productsSelected && !marginCaptured;
  const showConflict = status === "done" && productsSelected && marginCaptured && hasConflict && !resolved;
  const showSuccess = status === "done" && productsSelected && marginCaptured && (!hasConflict || resolved);

  const title = showSuccess
    ? "Shopify connected"
    : showConflict
      ? "Shopify import complete"
      : showMargin
        ? "One last thing"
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
          hydration={hydration}
          onContinue={() => setProductsSelected(true)}
        />
      )}

      {showMargin && (
        <MarginInput
          result={result}
          onContinue={(data) => setMarginCaptured(data)}
        />
      )}

      {showConflict && (
        <HydrationComplete
          result={result}
          brandConflict={brandConflict}
          onResolve={resolveBrandConflict}
          onResolved={() => setResolved(true)}
        />
      )}

      {showSuccess && (
        <ShopifyConnectedSuccess
          result={result}
          marginPercent={marginCaptured.marginPercent}
          aovCents={marginCaptured.aovCents}
          onGoToProducts={onGoToProducts}
          onGoToProjections={onGoToProjections}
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
