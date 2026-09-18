"use client";

import { useState } from "react";
import SettingsDrawer from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit/SettingsDrawer";

/**
 * Shared shell for every field editor. Owns the saving lifecycle — disable Save
 * while in flight, surface failure, close on success — so each editor can be
 * only its form. `canSave` gates Save; pass false when the value is invalid.
 *
 * ⚠️ IT RENDERS AS THE DRAWER NOW, NOT A CENTRED MODAL, AND THE NAME IS LEFT
 * ALONE ON PURPOSE. Eleven editors import this. Changing the shell converts all
 * of them in one move, where renaming the file would have been eleven mechanical
 * edits and eleven chances to miss one. The whole point of the change is that
 * every setting is edited the same way, so the shell is the right seam.
 */
export default function PlanFieldModal({
  isOpen,
  onClose,
  title,
  description,
  children,
  onSave,
  canSave = true,
  saveLabel = "Save",
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const handleSave = async () => {
    if (!canSave || saving) return;
    setSaving(true);
    setError(null);
    try {
      await onSave();
      onClose();
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    if (saving) return;
    setError(null);
    onClose();
  };

  return (
    <SettingsDrawer
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      description={description}
      onSave={handleSave}
      canSave={canSave}
      saving={saving}
      error={error}
      saveLabel={saveLabel}
    >
      <div className="space-y-4">{children}</div>
    </SettingsDrawer>
  );
}
