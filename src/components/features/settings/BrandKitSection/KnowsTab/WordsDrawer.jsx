"use client";

import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui";
import { SettingsDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import ExampleList from "./ExampleList";
import { WORDS_GROUP as GROUP } from "./factKinds";
import { splitWords } from "./ruleLists";

/**
 * Adds words Blot must never use, or edits one (`open.item`, a string). Adding takes several at
 * once, split on commas.
 *
 * ⚠️ NO "IMPROVE WITH AI" ON PURPOSE. checkAdCopy refuses an ad that uses one of these as a whole
 * word, so the owner's exact word is the rule. A rewrite would change what gets blocked.
 */
export default function WordsDrawer({ open, onSave, onClose }) {
  const last = useRef(open);
  if (open) last.current = open;
  const item = last.current?.item || null;
  const [text, setText] = useState("");

  useEffect(() => { if (open) setText(open.item || ""); }, [open]);

  const words = item ? [text.trim()].filter(Boolean) : splitWords(text);
  const canSave = words.length > 0 && (!item || words[0] !== item);
  const save = () => {
    if (!canSave) return;
    onSave(words, item);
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
      <p className="mb-2 text-sm text-ink">
        {item ? "Blot blocks any ad that uses this word." : "Blot blocks any ad that uses one of these. Separate several with commas."}
      </p>
      <Input
        data-drawer-autofocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") save(); }}
        placeholder="Type it here"
        aria-label="Word to avoid"
      />
      <div className="mt-6">
        <ExampleList examples={[]} loading={false} fallback={GROUP.examples} />
      </div>
    </SettingsDrawer>
  );
}
