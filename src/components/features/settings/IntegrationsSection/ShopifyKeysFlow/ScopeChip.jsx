"use client";

import { useState } from "react";

/**
 * One permission name, click to copy.
 *
 * ⚠️ IT IS A COPY BUTTON BECAUSE THE VALUE HAS TO BE EXACT. `read_products` is
 * typed into Shopify's scopes box by hand otherwise, and a person who types
 * `read_product` gets a connection that authenticates, saves, and imports
 * nothing. Removing the typo removes the whole failure mode.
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
