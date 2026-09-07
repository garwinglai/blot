"use client";

import { useState, lazy, Suspense } from "react";
import { Modal } from "@/components/ui/Modal";
import { useProductForm } from "./useProductForm";
import ProductImageField from "./ProductImageField";
import ProductDetailFields from "./ProductDetailFields";

const ProductImagePicker = lazy(() => import("../ProductImagePicker"));

/**
 * One product, whole: the photo on the left, everything else on the right.
 *
 * It is both the add form and the detail view. A row in the panel opens it with
 * a `product`; the Add button opens it without one. Same fields either way,
 * because "what a product is" doesn't change between creating one and reading
 * one back, and a second component would drift from the first.
 *
 * ⚠️ TWO COLUMNS BECAUSE THE PHOTO IS THE POINT. Stacked, the image sat as a
 * 56px chip above the form and you couldn't tell which product you had open.
 * It gets a column of its own, at the size you'd actually judge a product shot.
 *
 * @param {object|null} product — the row to edit; null to create
 * @param {function} onSaved — handed the saved product
 * @param {function} [trackSave] — panel's save-status wrapper
 */
export default function ProductModal({ isOpen, ...rest }) {
  // ⚠️ UNMOUNTED WHILE CLOSED, NOT JUST HIDDEN. Two callers keep this rendered
  // all the time and toggle `isOpen`, so a form that held its state would show
  // the last half-typed product the next time it opened — and, worse, would
  // show one row's values when a different row was clicked. Every open starts
  // from the product it was handed.
  if (!isOpen) return null;
  return <ProductModalBody {...rest} />;
}

function ProductModalBody({ onClose, product = null, onSaved, trackSave }) {
  const form = useProductForm(product);
  const [pickerOpen, setPickerOpen] = useState(false);

  const handleClose = () => {
    if (form.saving) return;
    onClose();
  };

  const handleSave = async () => {
    const run = () => form.save();
    const saved = trackSave ? await trackSave(run) : await run();
    if (!saved) return;
    onSaved?.(saved);
    onClose();
  };

  return (
    <Modal
      isOpen
      onClose={handleClose}
      title={form.editing ? "Product" : "Add product"}
      maxWidth="max-w-2xl"
      showCloseButton
      // The picker sits on top with its own backdrop and Escape is unhandled
      // there, so without this Escape would close the form behind it.
      closeOnEscape={!pickerOpen}
      closeOnBackdrop={!pickerOpen}
      footer={
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={form.saving}
            className="px-3 py-1.5 text-[12px] font-medium text-slate hover:text-ink disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!form.canSave}
            className="px-3 py-1.5 text-[12px] font-medium text-white bg-coal hover:bg-coal/85 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors"
          >
            {form.saving ? "Saving..." : form.editing ? "Save changes" : "Save product"}
          </button>
        </div>
      }
    >
      <div className="grid gap-5 sm:grid-cols-[minmax(0,220px)_minmax(0,1fr)]">
        <ProductImageField
          image={form.image}
          onPick={() => setPickerOpen(true)}
          onClear={() => form.setImage(null)}
        />
        <ProductDetailFields fields={form.fields} set={form.set} autoFocus={!form.editing} />
      </div>

      {form.error && <p className="mt-3 text-[12px] text-apricot">{form.error}</p>}

      {pickerOpen && (
        <Suspense fallback={null}>
          <ProductImagePicker
            single
            onSelect={(assets) => {
              if (assets[0]) form.setImage(assets[0]);
              setPickerOpen(false);
            }}
            onClose={() => setPickerOpen(false)}
          />
        </Suspense>
      )}
    </Modal>
  );
}
