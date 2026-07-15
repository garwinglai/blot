"use client";

import { useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { useBrandKit, useAssets } from "@/hooks/brand";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import FormConfigColumn from "./FormConfigColumn";
import FormPreview from "./FormPreview";
import ApplyToAdsPicker from "./ApplyToAdsPicker";
import { hydrateSpec, isPrivacyValid, diffSpec } from "./formSpec";

/**
 * InstantFormEditorModal — configure the Meta Instant Form for a leads plan.
 *
 * The in-ad form leads fill out. The form attaches to the ad's creative (Meta's
 * model), so it can differ per ad — this editor saves to whichever ads you pick
 * (the current ad by default, or all). The left column is the editor; the right
 * column is a phone mockup that mimics what a lead SEES when they tap the form.
 *
 * Save posts the spec + chosen ad indices to /api/plans/[id]/lead-form, which
 * just persists it into the plan's fact sheet — NO Meta call. Meta creates the
 * real form at push time. Without a privacy-policy URL we still save the draft
 * (a note flags the missing policy, which the launch review requires).
 */
export default function InstantFormEditorModal({ isOpen, onClose, planId, currentAdIndex = null, spec: initialSpec, onSaved }) {
  const [spec, setSpec] = useState(() => hydrateSpec(initialSpec));
  // Baseline captured once on open. Save applies only the fields that differ from
  // this to the picked ads (merge), so each ad keeps its own untouched fields.
  const baseline = useRef(hydrateSpec(initialSpec)).current;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const { draft, refresh } = useCohortDraft(planId);
  const creatives = draft?.creatives || [];
  // Business identity for the preview's privacy + thank-you screens, so the
  // mockup reads exactly like the live form leads will see. Name is nested under
  // brandKit.business; the logo is a brand asset (is_logo), not a top-level field.
  const { brandKit } = useBrandKit();
  // rawAssets is unfiltered — the filtered `assets` list can hide the logo behind
  // the active category tab, so we search the full set for the brand's logo.
  const { rawAssets } = useAssets();
  const logoAsset = (rawAssets || []).find((a) => a.is_logo || a.asset_category === "logo");
  const business = {
    name: brandKit?.business?.business_name || null,
    avatarUrl: logoAsset?.url || null,
  };
  // Which ads to save to. The ad you opened from is checked by default; the
  // picker lets you extend to all ads or a subset.
  const [selected, setSelected] = useState(() => new Set(currentAdIndex != null ? [currentAdIndex] : []));

  const patch = (fields) => setSpec((s) => ({ ...s, ...fields }));

  // Intro screen is opt-in. It counts as "present" only when the loaded form has
  // a COMPLETE intro (both headline and body) — a stray leftover headline that
  // Meta won't ship reads as no intro. The user adds/removes it explicitly;
  // removing wipes the copy. The preview steps through all screens on its own.
  const [hasIntro, setHasIntro] = useState(() => Boolean(initialSpec?.headline && initialSpec?.description));
  const addIntro = () => setHasIntro(true);
  const removeIntro = () => { setHasIntro(false); patch({ headline: "", description: "" }); };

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
    try {
      // Only the fields changed this session, merged onto each picked ad's form.
      const changes = diffSpec(baseline, spec);
      const res = await fetch(`/api/plans/${planId}/lead-form`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ changes, adIndices: [...selected], currentAdIndex }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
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
  // "Apply these changes to" only makes sense once there's a change to apply, so
  // the picker (and the "applying to N ads" hint) stay hidden until the user edits.
  const hasChanges = Object.keys(diffSpec(baseline, spec)).length > 0;

  // Footer stays pinned (always reachable) while the form body scrolls. The
  // apply-to-ads picker, the save error, and the buttons all live here so the
  // whole "who gets these changes + save" block is one fixed bar at the bottom.
  const footer = (
    <div className="space-y-3">
      {hasChanges && (
        <ApplyToAdsPicker
          creatives={creatives}
          selected={selected}
          onToggle={toggle}
          onSelectAll={selectAll}
          currentAdIndex={currentAdIndex}
        />
      )}
      {error && <p className="text-[12px] text-red-600">{error}</p>}
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-slate/60 max-w-[55%] leading-snug">
          {isPrivacyValid(spec)
            ? "Ready to launch."
            : "Add your privacy policy link to finish. You can save now and add it later."}
          {hasChanges && creatives.length > 1 && ` Applying to ${appliedCount} ${appliedCount === 1 ? "ad" : "ads"}.`}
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
      <div className="grid grid-cols-1 md:grid-cols-[1fr_320px] gap-6">
        <FormConfigColumn spec={spec} patch={patch} hasIntro={hasIntro} onAddIntro={addIntro} onRemoveIntro={removeIntro} />
        <FormPreview spec={spec} hasIntro={hasIntro} business={business} />
      </div>
    </Modal>
  );
}
