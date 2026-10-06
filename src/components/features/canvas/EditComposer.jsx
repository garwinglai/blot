"use client";

import { useState } from "react";
import { PaperClipIcon, ArrowUpIcon, XMarkIcon } from "@heroicons/react/24/outline";
import Tooltip from "@/components/ui/Tooltip";
import { MARK_COLOR } from "./BrushLayer";

function Attachment({ children, onRemove, label }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate/20 bg-paper pl-1 pr-1 py-0.5 text-[12px] text-slate">
      {children}
      <button type="button" onClick={onRemove} aria-label={label} className="p-0.5 rounded text-slate hover:text-ink">
        <XMarkIcon className="w-3.5 h-3.5" />
      </button>
    </span>
  );
}

/**
 * The prompt box: the main way to edit. Enter sends, Shift+Enter is a new line.
 * The paperclip attaches a reference image (a style to match, a product to
 * place). When the brush has marked an area, it shows here too, so it's clear
 * the next message is aimed at that spot.
 */
export default function EditComposer({ disabled, busy, marked, onClearMark, referenceUrl, onPickReference, onClearReference, onSend }) {
  const [text, setText] = useState("");
  const canSend = !!text.trim() && !disabled && !busy;

  const send = async () => {
    if (!canSend) return;
    const ask = text.trim();
    setText("");
    // A failed edit hands the words back, so nobody retypes a long ask.
    if ((await onSend(ask)) === false) setText(ask);
  };

  return (
    <div className="rounded-xl border border-slate/20 bg-raised px-2.5 pt-2 pb-1.5 focus-within:border-plum transition-colors">
      {(marked || referenceUrl) && (
        <div className="flex flex-wrap gap-1.5 mb-1.5">
          {marked && (
            <Attachment onRemove={onClearMark} label="Clear the marked area">
              <span className="w-4 h-4 rounded-sm opacity-60" style={{ background: MARK_COLOR }} />
              Marked area
            </Attachment>
          )}
          {referenceUrl && (
            <Attachment onRemove={onClearReference} label="Remove reference image">
              <img src={referenceUrl} alt="" className="w-5 h-5 rounded-sm object-cover" />
              Reference
            </Attachment>
          )}
        </div>
      )}
      <textarea
        id="canvas-edit-prompt"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); }
        }}
        placeholder={marked ? "What should change in the marked area?" : "Describe a change, like make the headline bigger"}
        rows={2}
        disabled={disabled}
        aria-label="Describe a change"
        className="w-full resize-none bg-transparent px-1 text-sm text-ink placeholder:text-slate outline-none disabled:opacity-50"
      />
      <div className="flex items-center justify-between">
        <Tooltip label="Add a reference image">
          <button
            type="button"
            onClick={onPickReference}
            disabled={disabled}
            aria-label="Add a reference image"
            className="flex items-center justify-center w-8 h-8 rounded-md text-slate hover:text-ink hover:bg-slate/10 transition-colors disabled:opacity-40"
          >
            <PaperClipIcon className="w-4 h-4" />
          </button>
        </Tooltip>
        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          aria-label="Apply change"
          className="flex items-center justify-center w-8 h-8 rounded-lg bg-plum text-on-plum hover:bg-plum/90 transition-colors disabled:opacity-35 disabled:cursor-not-allowed"
        >
          <ArrowUpIcon className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
}
