"use client";

import { useState, lazy, Suspense } from "react";
import { Modal } from "@/components/ui/Modal";
import { PRODUCT_TYPE_OPTIONS } from "@/constants/productTypes";
import ProductImagesField from "./ProductImagesField";

const ProductImagePicker = lazy(() => import("../ProductImagePicker"));

/**
 * Add-product modal. Replaces the old "create blank row, edit inline" flow
 * because new rows got lost mid-list when the user already had a lot of
 * products. Modal collects the full product metadata up front, images included
 * — the same ProductImagePicker the row uses, so there is one way to pick
 * images. Picks are held locally and linked by the create call, since the
 * product has no id to link against until it is saved.
 *
 * Required: title + price. Everything else (URL, AOV, margin, type, images)
 * optional.
 *
 * onCreated(product, title) — caller revalidates SWR and can scope the
 * search filter to surface the new row immediately.
 */
export default function AddProductModal({ isOpen, onClose, onCreated }) {
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [url, setUrl] = useState("");
  const [aov, setAov] = useState("");
  const [margin, setMargin] = useState("");
  const [productType, setProductType] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState([]);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const reset = () => {
    setTitle("");
    setPrice("");
    setUrl("");
    setAov("");
    setMargin("");
    setProductType("");
    setDescription("");
    setImages([]);
    setPickerOpen(false);
    setError(null);
    setSaving(false);
  };

  // The picker returns everything currently selected, so merge on id rather
  // than append — reopening it must not duplicate what is already staged.
  const handleImagesSelected = (assets) => {
    setImages((prev) => {
      const byId = new Map(prev.map((a) => [a.id, a]));
      for (const a of assets) byId.set(a.id, a);
      return [...byId.values()];
    });
    setPickerOpen(false);
  };

  const handleClose = () => {
    if (saving) return;
    reset();
    onClose();
  };

  const priceNum = parseFloat(price);
  const canSave = title.trim() !== "" && Number.isFinite(priceNum) && priceNum > 0 && !saving;

  const handleSave = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);

    const body = {
      title: title.trim(),
      price_cents: Math.round(priceNum * 100),
    };
    const aovNum = parseFloat(aov);
    if (aov.trim() !== "" && Number.isFinite(aovNum) && aovNum > 0) {
      body.aov_cents = Math.round(aovNum * 100);
    }
    const marginNum = parseFloat(margin);
    if (margin.trim() !== "" && Number.isFinite(marginNum)) {
      body.margin_percent = Math.round(marginNum);
    }
    if (url.trim() !== "") body.product_url = url.trim();
    if (productType) body.product_type = productType;
    if (description.trim() !== "") body.description = description.trim();
    if (images.length > 0) body.link_asset_ids = images.map((a) => a.id);

    try {
      const res = await fetch("/api/shopify/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to save product");
        setSaving(false);
        return;
      }
      const savedTitle = body.title;
      onCreated?.(data.product, savedTitle);
      reset();
      onClose();
    } catch (err) {
      setError(err?.message || "Failed to save product");
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={saving ? undefined : handleClose}
      title="Add product"
      maxWidth="max-w-md"
      showCloseButton
      // The picker sits on top with its own backdrop and Escape is unhandled
      // there, so without this Escape would close the form behind it.
      closeOnEscape={!pickerOpen}
    >
      <div className="space-y-3">
        <Field label="Product name" required>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Stainless water bottle"
            className="w-full px-3 py-2 text-[13px] bg-paper border border-slate/15 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors"
            autoFocus
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Price" required>
            <MoneyInput value={price} onChange={setPrice} placeholder="0.00" />
          </Field>
          <Field label="AOV" hint="Avg basket — leave blank to use price">
            <MoneyInput value={aov} onChange={setAov} placeholder="0.00" />
          </Field>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Margin" hint="% profit per sale">
            <PercentInput value={margin} onChange={setMargin} placeholder="0" />
          </Field>
          <Field label="Type">
            <select
              value={productType}
              onChange={(e) => setProductType(e.target.value)}
              className="w-full px-3 py-2 text-[13px] bg-paper border border-slate/15 rounded-lg text-ink outline-none focus:border-plum/40 transition-colors"
            >
              <option value="">—</option>
              {PRODUCT_TYPE_OPTIONS.map((t) => (
                <option key={t.value} value={t.value}>{t.label}</option>
              ))}
            </select>
          </Field>
        </div>

        <Field label="Product URL" hint="Where Meta sends traffic">
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://yourstore.com/products/..."
            className="w-full px-3 py-2 text-[13px] bg-paper border border-slate/15 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors"
          />
        </Field>

        <Field label="Description" hint="What it is, in plain words. Blot writes ad copy from this — be specific.">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="e.g. A 3D-printed ceramic jar that holds your pet's whiskers as a keepsake."
            className="w-full px-3 py-2 text-[13px] bg-paper border border-slate/15 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors resize-y"
          />
        </Field>

        {/* Not a <label> Field — clicking one would open the picker. */}
        <div>
          <span className="block text-[11px] font-medium text-ink/80 mb-1">Images</span>
          <ProductImagesField
            images={images}
            onPick={() => setPickerOpen(true)}
            onRemove={(id) => setImages((prev) => prev.filter((a) => a.id !== id))}
          />
          <span className="block text-[10px] text-slate/55 mt-1">
            Photos of the product. Blot builds ads from these.
          </span>
        </div>

        {error && <p className="text-[12px] text-apricot">{error}</p>}

        <div className="flex items-center justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={handleClose}
            disabled={saving}
            className="px-3 py-1.5 text-[12px] font-medium text-slate hover:text-ink disabled:opacity-50 transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={!canSave}
            className="px-3 py-1.5 text-[12px] font-medium text-white bg-coal hover:bg-coal/85 disabled:opacity-40 disabled:cursor-not-allowed rounded-lg shadow-sm transition-colors"
          >
            {saving ? "Saving..." : "Save product"}
          </button>
        </div>
      </div>

      {pickerOpen && (
        <Suspense fallback={null}>
          <ProductImagePicker
            onSelect={handleImagesSelected}
            onClose={() => setPickerOpen(false)}
          />
        </Suspense>
      )}
    </Modal>
  );
}

function Field({ label, hint, required, children }) {
  return (
    <label className="block">
      <span className="block text-[11px] font-medium text-ink/80 mb-1">
        {label}{required && <span className="text-apricot ml-0.5">*</span>}
      </span>
      {children}
      {hint && <span className="block text-[10px] text-slate/55 mt-0.5">{hint}</span>}
    </label>
  );
}

function MoneyInput({ value, onChange, placeholder }) {
  return (
    <div className="relative">
      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[12px] text-slate/50 pointer-events-none">$</span>
      <input
        type="text"
        inputMode="decimal"
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
        placeholder={placeholder}
        className="w-full pl-6 pr-3 py-2 text-[13px] bg-paper border border-slate/15 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors"
      />
    </div>
  );
}

function PercentInput({ value, onChange, placeholder }) {
  return (
    <div className="relative">
      <input
        type="number"
        min="0"
        max="100"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full pl-3 pr-6 py-2 text-[13px] bg-paper border border-slate/15 rounded-lg text-ink placeholder:text-slate/40 outline-none focus:border-plum/40 transition-colors [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-slate/50 pointer-events-none">%</span>
    </div>
  );
}
