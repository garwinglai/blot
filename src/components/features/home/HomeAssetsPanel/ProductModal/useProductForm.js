"use client";

import { useState } from "react";

const dollars = (cents) => (cents != null && cents > 0 ? (cents / 100).toFixed(2) : "");

/**
 * The product form's state and its one save call, for both the add and the edit
 * case. State is seeded from props once — the modal is only mounted while it is
 * open, so there is no stale-prop resync to do.
 *
 * ⚠️ The edit case sends nulls on purpose. Clearing the AOV, the URL or the
 * description has to reach the DB as null (that is how "not set" is told apart
 * from zero downstream), so every optional field is always in the body. POST
 * drops falsy optionals itself, so one body shape serves both verbs.
 */
export function useProductForm(product) {
  const editing = !!product;
  const [title, setTitle] = useState(product?.title || "");
  const [price, setPrice] = useState(dollars(product?.price_cents));
  const [url, setUrl] = useState(product?.product_url || "");
  const [aov, setAov] = useState(dollars(product?.aov_cents));
  // What one customer is worth, for a subscription or a service (productValueField). Kept beside the
  // AOV so switching the type never loses either.
  const [customerValue, setCustomerValue] = useState(dollars(product?.customer_value_cents));
  // The share of signups or leads that pay (closeRateFieldFor), for a subscription or a service.
  const [closeRate, setCloseRate] = useState(product?.close_rate_pct > 0 ? String(Number(product.close_rate_pct)) : "");
  const [margin, setMargin] = useState(product?.margin_percent ? String(product.margin_percent) : "");
  const [productType, setProductType] = useState(product?.product_type || "");
  const [description, setDescription] = useState(product?.description || "");
  // One image per product. Rows can hold more, so the first is shown and saving
  // unlinks the rest.
  const [image, setImage] = useState(product?.images?.[0] || null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const priceNum = parseFloat(price);
  const canSave = title.trim() !== "" && Number.isFinite(priceNum) && priceNum > 0 && !saving;

  const save = async () => {
    if (!canSave) return null;
    setSaving(true);
    setError(null);

    const aovNum = parseFloat(aov);
    const valueNum = parseFloat(customerValue);
    const marginNum = parseFloat(margin);
    const rateNum = parseFloat(closeRate);
    const body = {
      title: title.trim(),
      price_cents: Math.round(priceNum * 100),
      aov_cents: aov.trim() !== "" && Number.isFinite(aovNum) && aovNum > 0 ? Math.round(aovNum * 100) : null,
      customer_value_cents: customerValue.trim() !== "" && Number.isFinite(valueNum) && valueNum > 0 ? Math.round(valueNum * 100) : null,
      close_rate_pct: closeRate.trim() !== "" && Number.isFinite(rateNum) && rateNum > 0 && rateNum <= 100 ? rateNum : null,
      margin_percent: margin.trim() !== "" && Number.isFinite(marginNum) ? Math.round(marginNum) : 0,
      product_url: url.trim() || null,
      product_type: productType || null,
      description: description.trim() || null,
    };

    const existing = (product?.images || []).map((a) => a.id);
    const chosen = image?.id || null;
    if (editing) {
      body.productId = product.shopify_product_id || product.id;
      const stale = existing.filter((id) => id !== chosen);
      if (stale.length) body.unlink_asset_ids = stale;
      if (chosen && !existing.includes(chosen)) body.link_asset_ids = [chosen];
    } else if (chosen) {
      body.link_asset_ids = [chosen];
    }

    try {
      const res = await fetch("/api/shopify/products", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data?.error || "Failed to save product");
        setSaving(false);
        return null;
      }
      return data.product || { ...product, ...body };
    } catch (err) {
      setError(err?.message || "Failed to save product");
      setSaving(false);
      return null;
    }
  };

  return {
    editing,
    fields: { title, price, url, aov, customerValue, closeRate, margin, productType, description },
    set: { setTitle, setPrice, setUrl, setAov, setCustomerValue, setCloseRate, setMargin, setProductType, setDescription },
    image, setImage,
    saving, error, canSave, save,
  };
}
