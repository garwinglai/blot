"use client";

import { useState, useEffect } from "react";
import { TextArea } from "@/components/ui";
import FieldHeader from "./FieldHeader";

const MAX = 2000;

export default function BrandStoryField({ value = "", onChange }) {
  const [draft, setDraft] = useState(value);

  // Sync external updates (e.g. auto-derive populates the field
  // after the import step) without clobbering in-flight typing.
  useEffect(() => {
    if (value !== draft && document.activeElement?.tagName !== "TEXTAREA") {
      setDraft(value);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  function commit() {
    if (draft === value) return;
    onChange(draft.slice(0, MAX));
  }

  return (
    <div>
      <FieldHeader
        title="Brand story"
        description="Founder / origin narrative. Powers founder-angle creative hooks (the 'I built this for my mom' type)."
      />
      <TextArea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        placeholder="e.g. I started Acme after my own sensitive skin reacted to every store-bought serum…"
        rows={4}
        className="text-[13px]"
      />
      <div className="flex justify-between mt-1">
        {!draft && (
          <p className="text-[11px] text-slate/60">
            A brief origin story gives Blot a real human angle to work with.
          </p>
        )}
        <p className={`text-[11px] ml-auto ${draft.length > MAX ? "text-apricot" : "text-slate/60"}`}>
          {draft.length}/{MAX}
        </p>
      </div>
    </div>
  );
}
