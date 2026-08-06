"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { useFieldSaver } from "../useFieldSaver";
import { useRegenPulse } from "../useRegenPulse";
import { META_LIMITS } from "@/lib/ai/agents/blot/creativePhase/generation/metaLimits";
import FieldShell from "./FieldShell";
import CharCounter from "./CharCounter";

/**
 * The ad's primary text (Meta bodies[0]). Patches the full copy object
 * preserving headlines + descriptions.
 *
 * The textarea auto-grows to fit all of its content so every line stays
 * visible. A vertical-only drag handle (bottom-right) lets the user set their
 * own height; once dragged, auto-grow yields to the manual height and longer
 * content scrolls inside the field.
 */
export default function PrimaryTextField({ planId, adIndex, creative, onSaved, onPreviewChange }) {
  const currentText = creative.copy?.primary_texts?.[0]?.text || "";

  const { value, onChange, saving, error } = useFieldSaver({
    planId, adIndex, rowKey: "copy",
    currentValue: buildCopyWithPrimaryText(creative.copy, currentText),
    onSaved,
    onLocalChange: (v) => onPreviewChange?.("primary_text", v?.primary_texts?.[0]?.text || ""),
  });

  const text = value?.primary_texts?.[0]?.text || "";
  const { isPulsing, isPending } = useRegenPulse(adIndex, "primary_text", text);

  const textareaRef = useRef(null);
  // The field auto-grows to fit its content so every line stays visible — until
  // the user drags the bottom-right handle to set their own height. From then on
  // we stop auto-growing and let their manual height stand (content scrolls).
  const autoHeightRef = useRef(null);
  const userResizedRef = useRef(false);
  useLayoutEffect(() => {
    if (userResizedRef.current) return;
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    const h = el.scrollHeight;
    el.style.height = `${h}px`;
    autoHeightRef.current = h;
  }, [text]);

  // Detect a manual vertical drag: the element's height changed to something the
  // auto-grow didn't set. Once that happens, stop managing the height.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => {
      if (userResizedRef.current) return;
      if (autoHeightRef.current != null && el.style.height !== `${autoHeightRef.current}px`) {
        userResizedRef.current = true;
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <FieldShell
      label="Primary text"
      hint={<CharCounter field="primary_text" text={text} />}
      required
      saving={saving}
      updating={isPending}
      error={error}
    >
      <textarea
        ref={textareaRef}
        value={text}
        onChange={(e) => onChange(buildCopyWithPrimaryText(creative.copy, e.target.value))}
        disabled={isPending}
        maxLength={META_LIMITS.primary_text.api_max}
        rows={1}
        className={`w-full text-[12px] px-3 py-2 rounded-md border border-slate/25 bg-card text-ink resize-y overflow-y-auto min-h-[44px] focus:outline-none focus:ring-2 focus:ring-plum/30 ${isPulsing ? "animate-blot-field-pulse" : ""} ${isPending ? "opacity-50" : ""}`}
        placeholder="Main caption shown above the image"
      />
    </FieldShell>
  );
}

function buildCopyWithPrimaryText(existingCopy, newText) {
  return {
    primary_texts: newText ? [{ text: newText, length: newText.length }] : [],
    headlines: existingCopy?.headlines || [],
    descriptions: existingCopy?.descriptions || [],
  };
}
