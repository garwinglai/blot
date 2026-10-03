"use client";

import { useEffect, useRef, useState } from "react";
import { Input, TextArea } from "@/components/ui";
import { SettingsDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import ExampleList from "./ExampleList";
import ImproveButton from "./ImproveButton";
import { OFF_LIMITS_GROUP as GROUP } from "./factKinds";

/**
 * Adds an Off-limits rule, or edits one (`open.item`). Same drawer as a Business Context fact,
 * with a second box for why: Blot reads the reason too, so it can judge the cases the rule's
 * words do not cover. "Improve with AI" sharpens the rule and tidies the reason, never invents one.
 *
 * `open` is { item? } or null. `onSave(next, previous)` replaces `previous` when editing.
 */
export default function OffLimitsDrawer({ open, onSave, onClose }) {
  const last = useRef(open);
  if (open) last.current = open;
  const item = last.current?.item || null;
  const [topic, setTopic] = useState("");
  const [reason, setReason] = useState("");
  const [before, setBefore] = useState(null);
  const [note, setNote] = useState(null);

  useEffect(() => {
    if (!open) return;
    setTopic(open.item?.topic || "");
    setReason(open.item?.reason || "");
    setBefore(null);
    setNote(null);
  }, [open]);

  const typed = (fn) => (e) => { fn(e.target.value); setBefore(null); setNote(null); };
  const next = { topic: topic.trim(), reason: reason.trim() || null };
  const canSave = Boolean(next.topic) && (!item || next.topic !== item.topic || next.reason !== (item.reason || null));
  const save = () => {
    if (!canSave) return;
    onSave(next, item);
    onClose();
  };

  return (
    <SettingsDrawer
      isOpen={Boolean(open)}
      onClose={onClose}
      title={item ? `Edit ${GROUP.title}` : `Add to ${GROUP.title}`}
      description={GROUP.hint}
      onSave={save}
      canSave={canSave}
      saveLabel={item ? "Save" : "Add"}
    >
      <p className="mb-2 text-sm text-ink">Name what your ads must never say or show.</p>
      <TextArea data-drawer-autofocus rows={2} autoGrow value={topic} onChange={typed(setTopic)} placeholder="Type it here" aria-label="Off-limits rule" />
      <p className="mt-4 mb-2 text-sm text-ink">Why <span className="text-slate">(optional)</span></p>
      <Input value={reason} onChange={typed(setReason)} onKeyDown={(e) => { if (e.key === "Enter") save(); }} placeholder="A past rejection, a legal limit, a brand rule" aria-label="Why it is off-limits" />
      <div className="mt-2 flex items-start justify-end gap-3">
        {before && (
          <button type="button" onClick={() => { setTopic(before.topic); setReason(before.reason); setBefore(null); setNote(null); }} className="h-7 text-xs text-slate hover:text-ink">
            Undo
          </button>
        )}
        <ImproveButton
          endpoint="/api/brand-kit/improve"
          body={{ field: "off_limits", topic: next.topic, reason: next.reason || "" }}
          text={topic}
          ready={next.topic.length >= 4}
          onImproved={(out) => {
            if (out.topic !== topic || (out.reason || "") !== reason) setBefore({ topic, reason });
            setTopic(out.topic);
            setReason(out.reason || "");
            setNote(out.note || null);
          }}
        />
      </div>
      {note && <p className="mt-2 text-right text-xs text-slate">{note}</p>}

      <div className="mt-6">
        <ExampleList examples={[]} loading={false} fallback={GROUP.examples} />
      </div>
    </SettingsDrawer>
  );
}
