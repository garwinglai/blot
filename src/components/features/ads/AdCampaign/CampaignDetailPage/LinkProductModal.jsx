"use client";

import { useState } from "react";
import ProductChoiceModal from "@/components/features/ads/ProductChoiceModal";

/**
 * Pick the product a campaign is selling. Linking a product whose margin is
 * known is what lets the analysis judge real profit (not just return on ad
 * spend). On confirm we PATCH the campaign's product_id; the parent then offers
 * to re-analyze.
 *
 * ⚠️ IT USED TO BE ITS OWN SEARCHABLE LIST that saved on the row click, with no
 * confirm step and no sight of the numbers being chosen between. That made it
 * the one place in the app where picking a product looked and behaved unlike
 * every other place. It is now the shared ProductChoiceModal with unlinking
 * offered as a real row, so the same picker answers "what am I advertising?"
 * wherever the question comes up.
 *
 * `onLink` resolves false when the save failed, so the modal stays open and
 * says so instead of closing as if it worked.
 */
export default function LinkProductModal({ currentProductId, onLink, onClose }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function handleSelect(product) {
    if (saving) return;
    setSaving(true);
    setError(null);
    const ok = await onLink(product ? product.dbId : null);
    // On success the parent unmounts this modal, so only the failure path needs
    // to put it back in a usable state.
    if (ok === false) {
      setSaving(false);
      setError("That didn't save. Check your connection and try again.");
    }
  }

  return (
    <ProductChoiceModal
      isOpen
      title="Link a product"
      description="So Blot can judge profit, not just return on ad spend."
      currentProductId={currentProductId}
      onSelect={handleSelect}
      onCancel={() => {
        // Closing mid-save would leave the user unsure whether the link took.
        if (!saving) onClose();
      }}
      continueLabel="Link"
      busy={saving}
      error={error}
      allowNone
      noneBody="Profit reads as return on ad spend only — Blot can tell you what the campaign cost per sale, but not whether that sale made money."
    />
  );
}
