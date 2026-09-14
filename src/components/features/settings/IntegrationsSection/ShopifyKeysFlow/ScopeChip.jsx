"use client";

import { useState } from "react";

/**
 * One permission name, click to copy.
 *
 * A copy button because the value has to be exact. A typo like `read_product`
 * gives a connection that authenticates, saves, and imports nothing.
 */
export default function ScopeChip({ value }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard blocked (insecure context, denied permission). The value is
      // on screen and selectable, so there is nothing to apologise for.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      title="Copy"
      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-md border border-silver bg-paper font-mono text-xs text-ink hover:border-plum/50 transition-colors"
    >
      {value}
      <span className={`text-[10px] font-sans ${copied ? "text-plum" : "text-slate"}`}>
        {copied ? "Copied" : "Copy"}
      </span>
    </button>
  );
}
