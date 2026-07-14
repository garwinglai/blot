"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import FormConfigColumn from "./FormConfigColumn";
import FormPreview from "./FormPreview";
import { hydrateSpec, isPrivacyValid } from "./formSpec";

/**
 * InstantFormEditorModal — configure the Meta Instant Form for a leads plan.
 *
 * Every ad in a leads campaign captures leads through ONE campaign-wide form
 * (Meta owns it on the Page). This is the single place the user configures it.
 * The left column is the editor; the right column is a phone mockup that mimics
 * what a lead SEES when they tap the ad's form — so the user knows exactly what
 * they're shipping before it goes live.
 *
 * Save posts the full spec to /api/plans/[id]/lead-form. Meta MANDATES a
 * privacy-policy URL to CREATE the form, so without one we still save the spec
 * as a draft (the launch review flags the missing policy and points back here).
 * With a valid privacy URL the endpoint creates the Meta form and pins it.
 */
export default function InstantFormEditorModal({ isOpen, onClose, planId, spec: initialSpec, onSaved }) {
  const [spec, setSpec] = useState(() => hydrateSpec(initialSpec));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const patch = (fields) => setSpec((s) => ({ ...s, ...fields }));

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/plans/${planId}/lead-form`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(spec),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body?.error || "Couldn't save the form.");
      await onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-3xl" showCloseButton
      title="Instant Form" closeOnBackdrop={false}>
      <p className="text-[13px] text-slate/70 -mt-2 mb-4">
        This is the form leads fill out inside your ad. Same form on every ad in the campaign.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_260px] gap-6">
        <FormConfigColumn spec={spec} patch={patch} />
        <FormPreview spec={spec} />
      </div>

      {error && <p className="text-[12px] text-red-600 mt-4">{error}</p>}

      <div className="flex items-center justify-between gap-3 mt-5 pt-4 border-t border-silver/30">
        <p className="text-[11px] text-slate/60 max-w-[60%] leading-snug">
          {isPrivacyValid(spec)
            ? "Ready to launch."
            : "Add your privacy policy link to finish. You can save now and add it later."}
        </p>
        <div className="flex items-center gap-2">
          <button onClick={onClose} className="text-[13px] px-3 py-2 text-slate hover:text-ink transition-colors">
            Cancel
          </button>
          <button onClick={save} disabled={saving}
            className="text-[13px] px-4 py-2 rounded-md bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 transition-colors">
            {saving ? "Saving…" : "Save form"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
