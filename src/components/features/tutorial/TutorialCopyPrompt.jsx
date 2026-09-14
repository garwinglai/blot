"use client";

import { useEffect, useState } from "react";
import { ClipboardIcon, CheckIcon } from "@heroicons/react/24/outline";

/**
 * The example prompt at the foot of a "Try this" box, ready to take away.
 *
 * It copies, it does not send, and it does not fill the composer either:
 * every one of these starts a turn that costs credits and, in the campaign
 * case, produces a plan, so the owner pastes it, reads it, and presses send
 * themselves. Same rule the dock's prompts have always followed.
 *
 * The "@" is part of the copied string, not decoration: tagging the product
 * is what makes the answer about their catalogue rather than about a noun,
 * and pasting a prompt that ends in the tag lands them in the composer with
 * the picker already open. See parseInput.
 */
export default function TutorialCopyPrompt({ text }) {
  const [copied, setCopied] = useState(false);

  // The tick is a confirmation, not a state. Clearing it on a timer means the
  // button is ready again the next time somebody looks at it.
  useEffect(() => {
    if (!copied) return undefined;
    const id = setTimeout(() => setCopied(false), 1800);
    return () => clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      // Silent: the prompt is already on screen to select by hand, so an
      // error message would be noise about a convenience, not the task.
    }
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Prompt copied" : `Copy prompt: ${text}`}
      className="group mt-2.5 flex w-full items-center gap-2 rounded-lg border border-plum/25 bg-paper
        px-2.5 py-2 text-left transition-colors hover:border-plum/50"
    >
      {/* Mono, because it is a string to reproduce, not a sentence to read,
          and the "@" has to be unmistakable. */}
      <code className="min-w-0 flex-1 truncate font-mono text-[12.5px] leading-relaxed text-ink">
        {text}
      </code>
      <span className="flex shrink-0 items-center gap-1 text-[11px] font-medium text-plum">
        {copied ? (
          <CheckIcon className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <ClipboardIcon className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {copied ? "Copied" : "Copy"}
      </span>
    </button>
  );
}
