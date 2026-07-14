"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import FormConfigColumn from "./FormConfigColumn";
import FormPreview from "./FormPreview";
import ApplyToAdsPicker from "./ApplyToAdsPicker";
import { hydrateSpec, isPrivacyValid } from "./formSpec";

/**
 * InstantFormEditorModal — configure the Meta Instant Form for a leads plan.
 *
 * The in-ad form leads fill out. The form attaches to the ad's creative (Meta's
 * model), so it can differ per ad — this editor saves to whichever ads you pick
 * (the current ad by default, or all). The left column is the editor; the right
 * column is a phone mockup that mimics what a lead SEES when they tap the form.
 *
 * Save posts the spec + chosen ad indices to /api/plans/[id]/lead-form. Meta
 * MANDATES a privacy-policy URL to CREATE the form, so without one we still save
 * the spec as a draft (a red note flags the missing policy). With a valid
 * privacy URL the endpoint creates the Meta form and attaches it to the ads.
 */
export default function InstantFormEditorModal({ isOpen, onClose, planId, currentAdIndex = null, spec: initialSpec, onSaved }) {
  const [spec, setSpec] = useState(() => hydrateSpec(initialSpec));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [metaError, setMetaError] = useState(null);
  const { draft, refresh } = useCohortDraft(planId);
  const creatives = draft?.creatives || [];
  // Which ads to save to. The ad you opened from is checked by default; the
  // picker lets you extend to all ads or a subset.
  const [selected, setSelected] = useState(() => new Set(currentAdIndex != null ? [currentAdIndex] : []));

  const patch = (fields) => setSpec((s) => ({ ...s, ...fields }));
  const toggle = (idx) =>
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(idx)) next.delete(idx);
      else next.add(idx);
      return next;
    });
  const selectAll = (all) =>
    setSelected(all ? new Set(creatives.map((c) => c.ad_index)) : new Set(currentAdIndex != null ? [currentAdIndex] : []));

  async function save() {
    setSaving(true);
    setError(null);
    setMetaError(null);
    try {
      const res = await fetch(`/api/plans/${planId}/lead-form`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...spec, adIndices: [...selected] }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (body?.metaError) setMetaError(body.metaError);
        throw new Error(body?.error || "Couldn't save the form.");
      }
      await Promise.all([onSaved?.(), refresh?.()]);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const appliedCount = selected.size;

  // Footer stays pinned (always reachable) while the form body scrolls. The
  // save error lives here too so it's visible no matter how far you've scrolled.
  const footer = (
    <div className="space-y-2">
      {error && <p className="text-[12px] text-red-600">{error}</p>}
      {metaError && <p className="text-[10px] text-slate/50 font-mono leading-snug">Meta said: {metaError}</p>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate/60 max-w-[55%] leading-snug">
          {isPrivacyValid(spec)
            ? "Ready to launch."
            : "Add your privacy policy link to finish. You can save now and add it later."}
          {creatives.length > 1 && ` Saving to ${appliedCount} ${appliedCount === 1 ? "ad" : "ads"}.`}
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button onClick={onClose} className="text-[13px] px-3 py-2 text-slate hover:text-ink transition-colors">
            Cancel
          </button>
          <button onClick={save} disabled={saving}
            className="text-[13px] px-4 py-2 rounded-md bg-ink text-paper hover:bg-ink/90 disabled:opacity-50 transition-colors">
            {saving ? "Saving…" : "Save form"}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidth="max-w-3xl" showCloseButton
      title="Instant Form" closeOnBackdrop={false} heightClass="h-[90vh]" footer={footer}>
      <p className="text-[13px] text-slate/70 mb-4">
        This is the form leads fill out inside your ad.
      </p>
      <div className="grid grid-cols-1 md:grid-cols-[1fr_260px] gap-6">
        <FormConfigColumn spec={spec} patch={patch} />
        <FormPreview spec={spec} />
      </div>

      <ApplyToAdsPicker
        creatives={creatives}
        selected={selected}
        onToggle={toggle}
        onSelectAll={selectAll}
        currentAdIndex={currentAdIndex}
      />
    </Modal>
  );
}
