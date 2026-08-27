"use client";

import { useEffect, useState, lazy, Suspense } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { ChoiceModal, Button } from "@/components/ui";
import { useProducts } from "@/hooks/products/useProducts";
import { productChoices } from "./productChoices";

const AddProductModal = lazy(() =>
  import("@/components/features/home/HomeAssetsPanel/AddProductModal/AddProductModal")
);

// Sentinel for the optional "No product" row. A product id can never collide
// with it, so a selection is either a real dbId or an explicit unlink.
const NONE_KEY = "__none__";

/**
 * "Which product is this campaign for?" — the one product picker.
 *
 * Every campaign path goes through here, so an owner with an empty catalog can
 * never dead-end: "+ Product" opens the same AddProductModal the Products panel
 * uses, and on save the new product is refetched and pre-selected so they land
 * back exactly where they left off with their answer already picked.
 *
 * `onSelect(product)` receives the FULL product row, not just an id — callers
 * need its price, margin, and URL to seed a plan, and re-looking-it-up is how
 * two surfaces end up disagreeing about which product a campaign is for.
 */
export default function ProductChoiceModal({
  isOpen,
  onCancel,
  onSelect,
  currentProductId = null,
  title = "What are you advertising?",
  description = "Blot uses this product's price, margin, description, and images to plan the campaign and write the ads.",
  continueLabel = "Continue",
  busy = false,
  error = null,
  // Offer "No product" as a real choice. Only for surfaces where unlinking is
  // meaningful (an imported Meta campaign) — a campaign being CREATED always
  // advertises something, so the option would just be a way to build a plan
  // Blot cannot reason about.
  allowNone = false,
  noneLabel = "No product",
  noneBody = "Blot can still report return on ad spend, but without a price and margin it cannot tell you whether the campaign made money.",
}) {
  const { products, isLoading, refetch } = useProducts();
  const [selectedId, setSelectedId] = useState(currentProductId ?? (allowNone ? NONE_KEY : null));
  const [addOpen, setAddOpen] = useState(false);

  // Seed on the OPEN transition only. Reacting to currentProductId as well
  // would throw the owner's pick away if a background revalidation landed
  // mid-decision — the same trap useSeedOnOpen exists for.
  useEffect(() => {
    if (isOpen) setSelectedId(currentProductId ?? (allowNone ? NONE_KEY : null));
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = [
    ...(allowNone
      ? [{
          key: NONE_KEY,
          label: noneLabel,
          detail: { heading: noneLabel, body: noneBody },
        }]
      : []),
    ...productChoices(products),
  ];

  // A product created here is the answer to the question on screen. Refetch,
  // then select it — making them find their own new product in the list would
  // be asking them to do the same work twice.
  const handleCreated = async (product) => {
    setAddOpen(false);
    await refetch();
    if (product?.dbId) setSelectedId(product.dbId);
  };

  const addButton = (
    <button
      type="button"
      onClick={() => setAddOpen(true)}
      disabled={busy}
      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-dashed border-slate/30 text-[13px] text-slate hover:text-plum hover:border-plum/40 transition-colors disabled:opacity-50"
    >
      <PlusIcon className="w-4 h-4" />
      Product
    </button>
  );

  return (
    <>
      <ChoiceModal
        isOpen={isOpen && !addOpen}
        title={title}
        description={description}
        options={options}
        value={selectedId}
        onChange={setSelectedId}
        onCancel={onCancel}
        onContinue={() => {
          if (selectedId === NONE_KEY) return onSelect(null);
          const product = products.find((p) => p.dbId === selectedId);
          if (product) onSelect(product);
        }}
        continueLabel={continueLabel}
        busy={busy}
        error={error}
        isLoading={isLoading}
        leftFooter={addButton}
        detailPlaceholder="Pick a product to see its price, margin, and description."
        emptyState={
          <div className="py-10 text-center">
            <p className="text-[14px] font-medium text-ink mb-1">No products yet</p>
            <p className="text-[13px] text-slate mb-5 max-w-sm mx-auto leading-relaxed">
              Blot builds campaigns around what you sell. Add one and you can carry
              straight on from here.
            </p>
            <Button variant="primary" size="sm" onClick={() => setAddOpen(true)} className="gap-1.5">
              <PlusIcon className="w-4 h-4" />
              Add a product
            </Button>
          </div>
        }
      />
      {addOpen && (
        <Suspense fallback={null}>
          <AddProductModal
            isOpen={addOpen}
            onClose={() => setAddOpen(false)}
            onCreated={handleCreated}
          />
        </Suspense>
      )}
    </>
  );
}
