"use client";

import { useState, lazy, Suspense } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui";
import { useProductForm } from "./useProductForm";
import ProductImageField from "./ProductImageField";
import ProductDetailFields from "./ProductDetailFields";

const ProductImagePicker = lazy(() => import("../ProductImagePicker"));

/**
 * One product, whole: the photo on the left, everything else on the right.
 *
 * It is both the add form and the detail view. A row in the panel opens it with
 * a `product`; the Add button opens it without one. Same fields either way, so
 * the two cases cannot drift.
 *
 * The photo gets its own column, at the size you'd judge a product shot.
 *
 * @param {object|null} product — the row to edit; null to create
 * @param {function} onSaved — handed the saved product
 * @param {function} [trackSave] — panel's save-status wrapper
 */
export default function ProductModal({ isOpen, ...rest }) {
  // ⚠️ Unmounted while closed, not just hidden. Some callers keep this rendered
  // and toggle `isOpen`, so a form that held its state would reopen with stale
  // values. Every open starts from the product it was handed.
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
          <Button variant="subtle" onClick={handleClose} disabled={form.saving}>
            Cancel
          </Button>
          <Button onClick={handleSave} disabled={!form.canSave} loading={form.saving}>
            {form.saving ? "Saving…" : form.editing ? "Save changes" : "Save product"}
          </Button>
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
