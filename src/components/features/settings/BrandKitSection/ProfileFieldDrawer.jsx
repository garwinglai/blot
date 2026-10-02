"use client";

import { useEffect, useRef, useState } from "react";
import { TextArea } from "@/components/ui";
import { SettingsDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import ExampleList from "./KnowsTab/ExampleList";
import ImproveButton from "./KnowsTab/ImproveButton";
import { PROFILE_FIELDS } from "./profileFields";

/**
 * Edits the Business tab's Description or Audience in the same right-hand drawer Business Context
 * uses, with two examples and "Improve with AI". An improvement can be undone back to the
 * owner's own words. `field` is the column name, or null when closed.
 */
export default function ProfileFieldDrawer({ field, value, onSave, onClose }) {
  // The field stays on screen through the slide-out, after the caller has cleared it.
  const last = useRef(field);
  if (field) last.current = field;
  const config = PROFILE_FIELDS[last.current] || null;
  const [text, setText] = useState("");
  const [before, setBefore] = useState(null);
  const [note, setNote] = useState(null);

  useEffect(() => {
    if (!field) return;
    setText(value || "");
    setBefore(null);
    setNote(null);
  }, [field]); // eslint-disable-line react-hooks/exhaustive-deps

  const clean = text.trim();
  const canSave = clean !== (value || "").trim();
  const save = () => {
    if (!canSave) return;
    onSave(field, clean);
    onClose();
  };

  return (
    <SettingsDrawer
      isOpen={Boolean(field)}
      onClose={onClose}
      title={config ? `Edit ${config.title}` : ""}
      description={config?.hint}
      onSave={save}
      canSave={canSave}
    >
      <p className="mb-2 text-sm text-ink">{config?.prompt}</p>
      <TextArea
        data-drawer-autofocus
        rows={5}
        autoGrow
        value={text}
        onChange={(e) => { setText(e.target.value); setBefore(null); setNote(null); }}
        onKeyDown={(e) => { if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save(); }}
        placeholder={config?.placeholder}
        aria-label={config?.title}
      />
      <div className="mt-2 flex items-start justify-end gap-3">
        {before !== null && (
          <button type="button" onClick={() => { setText(before); setBefore(null); setNote(null); }} className="h-7 text-xs text-slate hover:text-ink">
            Undo
          </button>
        )}
        <ImproveButton
          endpoint="/api/brand-kit/improve"
          body={{ field: last.current, text: clean }}
          text={text}
          onImproved={(out) => { if (out.text !== text) setBefore(text); setText(out.text); setNote(out.note || null); }}
        />
      </div>
      {note && <p className="mt-2 text-right text-xs text-slate">{note}</p>}

      <div className="mt-6">
        <ExampleList examples={[]} loading={false} fallback={config?.examples} />
      </div>
    </SettingsDrawer>
  );
}
