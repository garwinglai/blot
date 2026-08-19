"use client";

import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import FieldShell from "./FieldShell";

// ⚠️ IMPORTED, NEVER COPIED. This list was duplicated here and drifted: it kept
// offering GET_STARTED after that value was removed for being refused by Meta's
// link_data.call_to_action, so the dropdown promised a button the push could not
// ship. The owner's menu and the enum the plan validates against are one list.
import { META_CTAS } from "@/lib/ai/agents/blot/creativePhase/generation/singleAdSchema";

const PRETTY = (s) =>
  s.split("_").map((w) => w[0] + w.slice(1).toLowerCase()).join(" ");

export default function CtaField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "cta",
    currentValue: creative.cta || "",
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("cta", v || null),
  });
  const { isPulsing, isPending } = useRegenPulse(adIndex, "cta", value);

  return (
    <FieldShell
      label="CTA"
      required
      saving={saving}
      updating={isPending}
      error={error}
    >
      <select
        value={value || ""}
        onChange={(e) => onChange(e.target.value || null)}
        disabled={isPending}
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink focus:outline-none focus:ring-2 focus:ring-plum/30 ${isPulsing ? "animate-blot-field-pulse" : ""} ${isPending ? "opacity-50" : ""}`}
      >
        <option value="">Pick the button label for this ad…</option>
        {META_CTAS.map((c) => (
          <option key={c} value={c}>{PRETTY(c)}</option>
        ))}
      </select>
    </FieldShell>
  );
}
