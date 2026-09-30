"use client";

import { useState, useEffect } from "react";
import { TextArea } from "@/components/ui";
import FieldHeader from "./FieldHeader";
import { LockToggle } from "../LockToggle";

const MAX = 1000;

export default function PositioningNotesField({ value = "", onChange, lock = null }) {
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
        title="Positioning"
        action={lock && <LockToggle {...lock} />}
        right={
          <span className={`text-xs ${draft.length > MAX ? "text-apricot" : "text-slate"}`}>
            {draft.length}/{MAX}
          </span>
        }
      />
      <TextArea
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        placeholder="e.g. Premium science-led skincare for buyers who've outgrown drugstore brands."
        rows={1}
        autoGrow
      />
    </div>
  );
}
