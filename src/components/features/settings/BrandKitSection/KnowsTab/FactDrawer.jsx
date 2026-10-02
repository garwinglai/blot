"use client";

import { useEffect, useRef, useState } from "react";
import { TextArea } from "@/components/ui";
import { SettingsDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { useFactExamples } from "@/hooks";
import ExampleList from "./ExampleList";
import ImproveButton from "./ImproveButton";

/**
 * Adds a fact to a Business Context section, or edits one (`open.fact`). Slides in from the right
 * of the Brand Kit panel with two read-only examples written for this business, and "Improve with
 * AI" once there is a proper line. An improvement can be undone back to the owner's own words.
 *
 * `open` is { group, fact? } or null.
 */
export default function FactDrawer({ open, onAdd, onEdit, onClose }) {
  // The section stays on screen through the slide-out, after the caller has cleared it.
  const last = useRef(open);
  if (open) last.current = open;
  const { group, fact } = last.current || {};
  const editing = Boolean(fact);
  const [text, setText] = useState("");
  const [before, setBefore] = useState(null);
  const [note, setNote] = useState(null);
  const [saving, setSaving] = useState(false);
  const { examples, loading } = useFactExamples(group?.kind);

  useEffect(() => {
    if (!open) return;
    setText(open.fact?.text || "");
    setBefore(null);
    setNote(null);
  }, [open]);

  const clean = text.trim();
  const canSave = Boolean(clean) && (!editing || clean !== fact.text);
  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    try {
      if (editing) await onEdit(fact.id, clean);
      else await onAdd(group.kind, clean);
      onClose();
    } finally { setSaving(false); }
  };

  return (
    <SettingsDrawer
      isOpen={Boolean(open)}
      onClose={onClose}
      title={group ? `${editing ? "Edit" : "Add to"} ${group.title}` : ""}
      description={group?.hint}
      onSave={save}
      canSave={canSave}
      saving={saving}
      saveLabel={editing ? "Save" : "Add"}
    >
      <p className="mb-2 text-sm text-ink">
        {editing ? "Make it true and specific to your business." : "Write one thing that is true about your business."}
      </p>
      <TextArea
        data-drawer-autofocus
        rows={3}
        autoGrow
        value={text}
        onChange={(e) => { setText(e.target.value); setBefore(null); setNote(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(); }}
        placeholder="Type it here"
        aria-label={group ? `${group.title} fact` : undefined}
      />
      <div className="mt-2 flex items-start justify-end gap-3">
        {before !== null && (
          <button type="button" onClick={() => { setText(before); setBefore(null); setNote(null); }} className="h-7 text-xs text-slate hover:text-ink">
            Undo
          </button>
        )}
        <ImproveButton
          body={{ kind: group?.kind, text: text.trim() }}
          text={text}
          disabled={saving}
          onImproved={(out) => { if (out.text !== text) setBefore(text); setText(out.text); setNote(out.note || null); }}
        />
      </div>
      {note && <p className="mt-2 text-right text-xs text-slate">{note}</p>}

      <div className="mt-6">
        <ExampleList examples={examples} loading={loading} fallback={group?.examples} />
      </div>
    </SettingsDrawer>
  );
}
