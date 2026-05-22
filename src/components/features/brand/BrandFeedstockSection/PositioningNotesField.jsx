"use client";

import { useState, useEffect } from "react";
import { TextArea } from "@/components/ui";
import FieldHeader from "./FieldHeader";

const MAX = 1000;

export default function PositioningNotesField({ value = "", onChange }) {
  const [draft, setDraft] = useState(value);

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
        title="Positioning notes"
        description="Free-form positioning text. Premium vs mass, science vs story, key differentiator. NOT a structured enum — Blot reads intent."
      />
      <TextArea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        placeholder="e.g. Premium science-led, position against drugstore alternatives — clinical claims allowed."
        rows={3}
        className="text-[13px]"
      />
      <div className="flex justify-between mt-1">
        {!draft && (
          <p className="text-[11px] text-slate/60">
            Helps Blot pick the right tone — luxury vs everyday, expert vs friendly.
          </p>
        )}
        <p className={`text-[11px] ml-auto ${draft.length > MAX ? "text-apricot" : "text-slate/60"}`}>
          {draft.length}/{MAX}
        </p>
      </div>
    </div>
  );
}
