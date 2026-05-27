"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

// Shared modal shell for every Summary field editor. Owns the saving
// lifecycle (disable Save while in flight, surface failure, close on
// success) so each per-field modal can focus on its form. canSave gates
// the Save button — pass false when the form has an invalid value.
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
    <Modal isOpen={isOpen} onClose={handleClose} title={title} showCloseButton maxWidth="max-w-md">
      {description && <p className="text-[13px] text-slate mb-4 leading-relaxed">{description}</p>}
      <div className="space-y-4">{children}</div>
      {error && (
        <div className="mt-4 text-[12px] text-apricot bg-apricot/10 border border-apricot/30 rounded-md px-3 py-2">{error}</div>
      )}
      <div className="mt-6 flex items-center justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={handleClose} disabled={saving}>Cancel</Button>
        <Button variant="primary" size="sm" onClick={handleSave} disabled={!canSave || saving} loading={saving}>{saveLabel}</Button>
      </div>
    </Modal>
  );
}
