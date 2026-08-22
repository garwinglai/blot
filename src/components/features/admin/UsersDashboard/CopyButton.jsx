"use client";

import { useState } from "react";
import { ClipboardDocumentIcon, CheckIcon } from "@heroicons/react/24/outline";

/**
 * Copy a value to the clipboard. Sits inside a clickable row, so it stops the
 * click from also opening the detail modal — copying an address and being
 * thrown into a popup is not two things anyone asked for at once.
 */
export default function CopyButton({ value, label = "Copy" }) {
  const [copied, setCopied] = useState(false);

  const copy = async (e) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value || "");
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked — no-op.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      title={copied ? "Copied" : label}
      aria-label={copied ? "Copied" : label}
      className={`shrink-0 rounded p-0.5 transition-colors ${
        copied ? "text-sage" : "text-slate/50 hover:text-ink"
      }`}
    >
      {copied ? (
        <CheckIcon className="w-3.5 h-3.5" strokeWidth={2.5} />
      ) : (
        <ClipboardDocumentIcon className="w-3.5 h-3.5" />
      )}
    </button>
  );
}
